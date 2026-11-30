/**
 * Structured, leveled logger for services/web server code.
 *
 * Why: web had ~520 raw console.* calls in its API routes and lib, and did not
 * read LOG_LEVEL at all — every debug line shipped in production, nothing was
 * leveled, and nothing was queryable. api and worker already log JSON via
 * pino; web was the outlier, and it is the largest surface.
 *
 * Why not pino here: the call sites are console-shaped — `(message, ...args)`
 * with errors and objects in any position — and pino's `(obj, msg)` signature
 * would silently drop or misplace those arguments in a mechanical migration.
 * This is a small console-compatible facade instead, so every converted call
 * keeps exactly the information it had:
 *
 *   logger.error('[Onyx] search failed:', err)
 *
 * In production (or LOG_FORMAT=json) each call becomes ONE JSON line:
 *
 *   {"time":"…","level":"error","service":"web","component":"Onyx",
 *    "msg":"[Onyx] search failed:","err":{"name":"Error","message":"…","stack":"…"}}
 *
 * — `component` is lifted from a leading "[Tag]" so existing prefixes become a
 * filterable field, Errors become `err`, objects become `data`. Elsewhere
 * (dev, tests, the browser) the original arguments pass straight through to
 * the matching console method, so local output and console spies are
 * unchanged.
 *
 * Levels: debug < info < warn < error. LOG_LEVEL (default `info` in
 * production, `debug` otherwise; `silent` disables) is read on every call, so
 * it can be flipped without a code change. console.log → info.
 *
 * Server code (src/app/api/**, src/lib/**) must use this — eslint's
 * no-console rule enforces it (eslint.config.mjs).
 */

/* eslint-disable no-console -- this module is the one sanctioned console sink. */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const SEVERITY: Record<LogLevel | 'silent', number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const SINK: Record<LogLevel, (...args: unknown[]) => void> = {
  debug: (...a) => console.debug(...a),
  info: (...a) => console.info(...a),
  warn: (...a) => console.warn(...a),
  error: (...a) => console.error(...a),
};

function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

function threshold(): number {
  const raw = (process.env.LOG_LEVEL ?? '').toLowerCase();
  if (raw in SEVERITY) return SEVERITY[raw as keyof typeof SEVERITY];
  return isProduction() ? SEVERITY.info : SEVERITY.debug;
}

function jsonMode(): boolean {
  if (typeof window !== 'undefined') return false; // browser: keep devtools-friendly output
  const fmt = (process.env.LOG_FORMAT ?? '').toLowerCase();
  if (fmt === 'json') return true;
  if (fmt === 'pretty') return false;
  return isProduction();
}

export interface SerializedError {
  name: string;
  message: string;
  stack?: string;
  code?: unknown;
  cause?: unknown;
}

export function serializeError(err: Error, depth = 0): SerializedError {
  const out: SerializedError = { name: err.name, message: err.message, stack: err.stack };
  const code = (err as { code?: unknown }).code;
  if (code !== undefined) out.code = code;
  const cause = (err as { cause?: unknown }).cause;
  if (cause !== undefined && depth < 3) {
    out.cause = cause instanceof Error ? serializeError(cause, depth + 1) : cause;
  }
  return out;
}

/** JSON.stringify that survives cycles, BigInt and Errors nested in data. */
function safeStringify(value: unknown): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(value, (_key, v) => {
    if (typeof v === 'bigint') return v.toString();
    if (v instanceof Error) return serializeError(v);
    if (v && typeof v === 'object') {
      if (seen.has(v)) return '[Circular]';
      seen.add(v);
    }
    return v;
  });
}

const COMPONENT_RE = /^\s*\[([^\]]{1,64})\]/;

export interface LogRecord {
  time: string;
  level: LogLevel;
  service: 'web';
  msg: string;
  component?: string;
  err?: SerializedError;
  errors?: SerializedError[];
  data?: unknown;
}

/** Fold console-style arguments into one structured record. */
export function toRecord(level: LogLevel, args: unknown[]): LogRecord {
  const textParts: string[] = [];
  const errors: SerializedError[] = [];
  const data: unknown[] = [];
  for (const arg of args) {
    if (arg instanceof Error) errors.push(serializeError(arg));
    else if (typeof arg === 'function') continue; // nothing useful to record
    // Strings and other primitives read as part of the message, as console prints them.
    else if (arg === null || typeof arg !== 'object') textParts.push(String(arg));
    else data.push(arg);
  }
  const msg = textParts.join(' ');
  const record: LogRecord = { time: new Date().toISOString(), level, service: 'web', msg };
  const component = COMPONENT_RE.exec(msg)?.[1];
  if (component) record.component = component;
  if (errors.length === 1) record.err = errors[0];
  else if (errors.length > 1) record.errors = errors;
  if (data.length === 1) record.data = data[0];
  else if (data.length > 1) record.data = data;
  return record;
}

function emit(level: LogLevel, args: unknown[]): void {
  if (SEVERITY[level] < threshold()) return;
  if (!jsonMode()) {
    SINK[level](...args);
    return;
  }
  let line: string;
  try {
    line = safeStringify(toRecord(level, args));
  } catch {
    line = JSON.stringify({ time: new Date().toISOString(), level, service: 'web', msg: String(args[0]) });
  }
  SINK[level](line);
}

/**
 * Methods are arrow functions so they can be passed by reference
 * (`.catch(logger.error)`), exactly like the console methods they replace.
 */
export const logger = {
  debug: (...args: unknown[]): void => emit('debug', args),
  info: (...args: unknown[]): void => emit('info', args),
  warn: (...args: unknown[]): void => emit('warn', args),
  error: (...args: unknown[]): void => emit('error', args),
  isLevelEnabled: (level: LogLevel): boolean => SEVERITY[level] >= threshold(),
};

export type Logger = typeof logger;
