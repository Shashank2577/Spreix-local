/**
 * Dependency readiness checks — one shape for every service's GET /ready.
 *
 * Why: every /health in the stack was an unconditional 200. api reported
 * healthy with a dead database, web's healthcheck hit a public landing page,
 * and worker/insightstream had no healthcheck at all — so compose's
 * `depends_on: service_healthy` gated startup on a meaningless signal and
 * nothing could tell a running process from a working one.
 *
 * The contract, identical in every service:
 *   GET /health — LIVENESS. Process is up and serving. Touches no dependency,
 *                 so it can never flap because Postgres blipped.
 *   GET /ready  — READINESS. Runs each DependencyCheck in parallel with a
 *                 hard timeout. Any CRITICAL failure → 503 `fail`. A
 *                 non-critical failure → 200 `degraded` (the service still
 *                 works, minus a feature) — the monitor alerts on both.
 *
 * Public vs detailed: /ready is reachable through Caddy for web/api/mcp. The
 * public body carries only per-check status. Error text, latency and detail
 * (which can name internal hosts) are returned only to callers that present
 * the service's internal key — the monitor does.
 *
 * COPIES: this file is duplicated byte-for-byte into
 *   services/{api,mcp,insightstream,worker,web}/src/lib/readiness.ts
 * because each service builds from its own Docker context and none shares a
 * package. scripts/check-shared-copies.sh fails CI if they drift — edit one,
 * then copy it to the others. It must stay dependency-free and import-free.
 */

export interface DependencyCheck {
  name: string;
  /**
   * true (default): a failure means this service cannot do its job → 503.
   * false: a feature is degraded but the service still serves → 200.
   */
  critical?: boolean;
  /** Resolve (optionally with detail) when healthy; throw when not. */
  run: (signal: AbortSignal) => Promise<Record<string, unknown> | void>;
}

export interface CheckResult {
  status: 'ok' | 'fail';
  critical: boolean;
  latencyMs: number;
  error?: string;
  detail?: Record<string, unknown>;
}

export type ReadinessStatus = 'ok' | 'degraded' | 'fail';

export interface ReadinessReport {
  status: ReadinessStatus;
  service: string;
  checks: Record<string, CheckResult>;
  timestamp: string;
}

export interface PublicReadinessReport {
  status: ReadinessStatus;
  service: string;
  checks: Record<string, { status: 'ok' | 'fail'; critical: boolean }>;
  timestamp: string;
}

/** Default per-check budget. Compose healthchecks time out at 5s. */
export const DEFAULT_CHECK_TIMEOUT_MS = 2500;

const MAX_ERROR_LENGTH = 300;

/**
 * Error → short, credential-free string. Connection errors routinely embed the
 * DSN (`postgresql://user:pass@host/db`); strip userinfo from any URL first.
 */
export function describeError(err: unknown): string {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const scrubbed = raw.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1***@');
  const oneLine = scrubbed.replace(/\s+/g, ' ').trim();
  return oneLine.length > MAX_ERROR_LENGTH ? `${oneLine.slice(0, MAX_ERROR_LENGTH)}…` : oneLine;
}

async function runOne(
  check: DependencyCheck,
  timeoutMs: number,
): Promise<CheckResult> {
  const critical = check.critical !== false;
  const controller = new AbortController();
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    const detail = await Promise.race([check.run(controller.signal), timeout]);
    return {
      status: 'ok',
      critical,
      latencyMs: Date.now() - started,
      ...(detail ? { detail } : {}),
    };
  } catch (err) {
    return {
      status: 'fail',
      critical,
      latencyMs: Date.now() - started,
      error: describeError(err),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Run every check in parallel, each bounded by `timeoutMs`. Never throws. */
export async function checkReadiness(
  service: string,
  checks: readonly DependencyCheck[],
  opts: { timeoutMs?: number } = {},
): Promise<ReadinessReport> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
  const results = await Promise.all(checks.map((c) => runOne(c, timeoutMs)));
  const byName: Record<string, CheckResult> = {};
  checks.forEach((c, i) => {
    byName[c.name] = results[i];
  });
  const failed = results.filter((r) => r.status === 'fail');
  const status: ReadinessStatus = failed.some((r) => r.critical)
    ? 'fail'
    : failed.length > 0
      ? 'degraded'
      : 'ok';
  return { status, service, checks: byName, timestamp: new Date().toISOString() };
}

/** 503 only when a critical dependency is down; degraded still serves. */
export function readinessStatusCode(report: ReadinessReport): 200 | 503 {
  return report.status === 'fail' ? 503 : 200;
}

/** Strip error text, latency and detail for unauthenticated callers. */
export function publicReadiness(report: ReadinessReport): PublicReadinessReport {
  const checks: PublicReadinessReport['checks'] = {};
  for (const [name, r] of Object.entries(report.checks)) {
    checks[name] = { status: r.status, critical: r.critical };
  }
  return { status: report.status, service: report.service, checks, timestamp: report.timestamp };
}
