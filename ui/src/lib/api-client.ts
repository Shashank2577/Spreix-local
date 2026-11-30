import { apiFetch as spreixFetch } from '@/lib/http';
/**
 * Typed fetch wrapper for in-app API calls.
 *
 * Why this exists: pages had been rolling their own `fetch('/api/...')` with
 * inconsistent error handling — some swallowed 4xx as success, some logged
 * raw responses, none had a single retry policy. Standardize here. New code
 * should call `apiGet` / `apiPost` instead of bare fetch.
 *
 * Scope: same-origin /api/* routes. Auth cookies flow automatically; do not
 * use this for third-party HTTP — use raw fetch for those.
 */

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
    readonly url: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

/** A 404 from our API: render "not found", not a retryable failure. */
export function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 404;
}

interface ApiOptions {
  signal?: AbortSignal;
  /** Override the default 30s request timeout (ms). 0 disables the timeout. */
  timeoutMs?: number;
  /** Extra headers; `Content-Type` is set automatically for JSON bodies. */
  headers?: Record<string, string>;
}

const DEFAULT_TIMEOUT_MS = 30_000;

async function request<T>(
  method: string,
  url: string,
  body: unknown,
  opts: ApiOptions = {},
): Promise<T> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ctrl = new AbortController();
  const timer = timeoutMs > 0 ? setTimeout(() => ctrl.abort(), timeoutMs) : null;

  const signal = opts.signal
    ? anySignal([opts.signal, ctrl.signal])
    : ctrl.signal;

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(opts.headers ?? {}),
    };
    if (body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await spreixFetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      credentials: 'same-origin',
    });

    const raw = await res.text();
    const parsed = raw ? safeJsonParse(raw) : undefined;

    if (!res.ok) {
      const msg =
        (parsed && typeof parsed === 'object' && parsed !== null && 'error' in parsed
          ? String((parsed as { error: unknown }).error)
          : null) ?? `${res.status} ${res.statusText}`;
      throw new ApiClientError(msg, res.status, parsed, url);
    }

    return parsed as T;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function safeJsonParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const ctrl = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      ctrl.abort(s.reason);
      return ctrl.signal;
    }
    s.addEventListener('abort', () => ctrl.abort(s.reason), { once: true });
  }
  return ctrl.signal;
}

export function apiGet<T>(url: string, opts?: ApiOptions): Promise<T> {
  return request<T>('GET', url, undefined, opts);
}

export function apiPost<T>(url: string, body?: unknown, opts?: ApiOptions): Promise<T> {
  return request<T>('POST', url, body, opts);
}

export function apiPatch<T>(url: string, body?: unknown, opts?: ApiOptions): Promise<T> {
  return request<T>('PATCH', url, body, opts);
}

export function apiPut<T>(url: string, body?: unknown, opts?: ApiOptions): Promise<T> {
  return request<T>('PUT', url, body, opts);
}

export function apiDelete<T>(url: string, opts?: ApiOptions): Promise<T> {
  return request<T>('DELETE', url, undefined, opts);
}
