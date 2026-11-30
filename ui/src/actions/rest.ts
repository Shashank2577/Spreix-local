/**
 * Shared plumbing for the REST replacements of the main repo's Next server actions
 * (app/actions/*.ts, `'use server'`, which talk to Prisma directly and cannot exist in a
 * static bundle). Each replacement keeps the server action's signature and its
 * `{ success, ... }` return shape so the ported UI is untouched.
 *
 * Response shapes handled here are the backend's real ones (docs/handoff/backend/README.md):
 *   success  { data }                         (new endpoints)  or a legacy bare object
 *   error    { error: { code, message } }     (ApiError envelope) or legacy { error: "text" }
 *   quota    { error: "text", code: "QUOTA_EXCEEDED", quota: { upgradeUrl, ... } }   (flat, HTTP 402)
 */
import { apiFetch } from '@/lib/http';

export interface RestResult<T> {
  ok: boolean;
  status: number;
  body: T | null;
  /** A network/parse failure, never an HTTP status. */
  transportError?: string;
}

export async function callRest<T>(path: string, init?: RequestInit): Promise<RestResult<T>> {
  try {
    const res = await apiFetch(path, init);
    const body = (await res.json().catch(() => null)) as T | null;
    return { ok: res.ok, status: res.status, body };
  } catch (error) {
    return { ok: false, status: 0, body: null, transportError: error instanceof Error ? error.message : String(error) };
  }
}

export const jsonPost = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** The text of an error body in either of the backend's shapes; null when it has none. */
export function errorText(body: unknown): string | null {
  const e = (body as { error?: unknown; message?: unknown } | null)?.error;
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
  const m = (body as { message?: unknown } | null)?.message;
  return typeof m === 'string' ? m : null;
}

/** Error text for a failed call: the server's own message when it sent one. */
export function failureMessage(r: RestResult<unknown>, fallback: string): string {
  if (r.transportError) return `${fallback} (${r.transportError})`;
  return errorText(r.body) ?? `${fallback} (HTTP ${r.status})`;
}

/** `E3601`-style code from an ApiError envelope, if present. */
export function errorCode(body: unknown): string | null {
  const e = (body as { error?: { code?: unknown } } | null)?.error;
  return e && typeof e === 'object' && typeof e.code === 'string' ? e.code : null;
}

/**
 * 404/405/501 from an endpoint the apps need but the backend does not have yet. Said plainly, with the endpoint named,
 * instead of "failed" or an empty success. A 404 that carries an ApiError code (E3101 recording not found, E3601 agent not
 * found, ...) is a real answer from a backend that HAS the endpoint, so it is not reported as "not supported".
 */
export function missingEndpoint(r: RestResult<unknown>, endpoint: string): string | null {
  if (r.transportError || ![404, 405, 501].includes(r.status)) return null;
  if (r.status === 404 && errorCode(r.body)) return null;
  return `The server does not support this yet (needs ${endpoint}; see docs/handoff/backend/06-document-generation.md).`;
}

export interface QuotaFields {
  code?: 'QUOTA_EXCEEDED';
  upgradeUrl?: string;
}

/** The flat 402 body `quotaErrorPayload` produces (lib/billing.ts). */
export function quotaFields(r: RestResult<unknown>): (QuotaFields & { error: string }) | null {
  if (r.status !== 402) return null;
  const b = r.body as { error?: unknown; quota?: { upgradeUrl?: unknown } } | null;
  return {
    error: typeof b?.error === 'string' ? b.error : 'Quota exceeded',
    code: 'QUOTA_EXCEEDED',
    upgradeUrl: typeof b?.quota?.upgradeUrl === 'string' ? b.quota.upgradeUrl : undefined,
  };
}
