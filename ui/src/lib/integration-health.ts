/**
 * Integration health registry — turns "silently degraded" into a signal.
 *
 * Why: the optional integrations (Onyx, mem0, cognee, wiki) were written to
 * never break the primary path, which is right — but every failure path
 * returned null / [] / false and at most logged a warning. A down Onyx made
 * chat fall back to pgvector and nobody could tell "no results" from "Onyx is
 * broken"; an unset COGNEE_URL was a silent no-op forever.
 *
 * Every integration client now reports each outcome here:
 *   recordIntegrationSuccess / recordIntegrationFailure / recordIntegrationUnconfigured
 * and the service's GET /ready includes `integrationsCheck()`, a NON-critical
 * check (an Onyx outage must not take web out of rotation) that reports
 * `degraded` once an integration has failed `threshold` times in a row, or —
 * in production — is not configured at all. The monitor alerts on degraded,
 * so the counters below are the metric, /ready is the health detail, and the
 * client's own log line is the log.
 *
 * Process-local by design: each container answers for its own view of the
 * integration, which is what an operator needs ("web cannot reach Onyx").
 *
 * COPIES: duplicated byte-for-byte in services/{web,worker}/src/lib/ (separate
 * build contexts). scripts/check-shared-copies.sh fails CI if they drift.
 * Keep it import-free apart from the sibling readiness module.
 */

import type { DependencyCheck } from './readiness';

export interface IntegrationState {
  name: string;
  configured: boolean;
  successes: number;
  failures: number;
  consecutiveFailures: number;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  lastOperation?: string;
  lastError?: string;
  unconfiguredReason?: string;
}

const MAX_ERROR_LENGTH = 300;
const registry = new Map<string, IntegrationState>();

function stateFor(name: string): IntegrationState {
  let s = registry.get(name);
  if (!s) {
    s = { name, configured: true, successes: 0, failures: 0, consecutiveFailures: 0 };
    registry.set(name, s);
  }
  return s;
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const scrubbed = raw.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1***@').replace(/\s+/g, ' ');
  return scrubbed.length > MAX_ERROR_LENGTH ? `${scrubbed.slice(0, MAX_ERROR_LENGTH)}…` : scrubbed;
}

export function recordIntegrationSuccess(name: string, operation?: string): void {
  const s = stateFor(name);
  s.configured = true;
  s.unconfiguredReason = undefined;
  s.successes += 1;
  s.consecutiveFailures = 0;
  s.lastSuccessAt = new Date().toISOString();
  if (operation) s.lastOperation = operation;
}

/** Returns the updated consecutive-failure count (handy for log lines). */
export function recordIntegrationFailure(name: string, operation: string, err: unknown): number {
  const s = stateFor(name);
  s.configured = true;
  s.unconfiguredReason = undefined;
  s.failures += 1;
  s.consecutiveFailures += 1;
  s.lastFailureAt = new Date().toISOString();
  s.lastOperation = operation;
  s.lastError = errorText(err);
  return s.consecutiveFailures;
}

/**
 * The integration was skipped because it is not configured. Returns true the
 * first time (so the caller logs once, not on every call).
 */
export function recordIntegrationUnconfigured(name: string, reason: string): boolean {
  const s = stateFor(name);
  const first = s.configured || s.unconfiguredReason !== reason;
  s.configured = false;
  s.unconfiguredReason = reason;
  return first;
}

export function integrationSnapshot(): Record<string, IntegrationState> {
  const out: Record<string, IntegrationState> = {};
  for (const [name, s] of registry) out[name] = { ...s };
  return out;
}

export function resetIntegrationHealthForTest(): void {
  registry.clear();
}

export interface IntegrationsCheckOptions {
  /** Consecutive failures before an integration counts as degraded. */
  threshold?: number;
  /** Treat "not configured" as degraded (true in production). */
  requireConfigured?: boolean;
}

/** Non-critical readiness check over every integration seen so far. */
export function integrationsCheck(opts: IntegrationsCheckOptions = {}): DependencyCheck {
  const threshold = opts.threshold ?? 3;
  return {
    name: 'integrations',
    critical: false,
    run: async () => {
      const snapshot = integrationSnapshot();
      const problems: string[] = [];
      for (const s of Object.values(snapshot)) {
        if (!s.configured && opts.requireConfigured) {
          problems.push(`${s.name} not configured (${s.unconfiguredReason})`);
        } else if (s.consecutiveFailures >= threshold) {
          problems.push(`${s.name} failed ${s.consecutiveFailures}x in a row (last: ${s.lastOperation}: ${s.lastError})`);
        }
      }
      if (problems.length > 0) {
        throw new Error(`degraded integrations: ${problems.join('; ')}`);
      }
      return snapshot as unknown as Record<string, unknown>;
    },
  };
}
