/**
 * The one door to the Spreix backend.
 *
 * Ported v2 code calls `fetch('/api/...')` with a same-origin relative path
 * (the main app is served by the same Next server as its API). A static bundle
 * loaded from disk has no such origin, so scripts/sync-from-main.mjs rewrites
 * those calls to `apiFetch`, which:
 *
 *   1. prefixes VITE_API_BASE_URL onto root-relative `/api/...` paths;
 *   2. attaches `Authorization: Bearer <device token>` to those paths ONLY.
 *      Absolute URLs (S3 signed URLs, third parties) pass through untouched,
 *      so the token can never leave our own backend;
 *   3. fails loudly: a native build with no base URL throws ApiConfigError
 *      instead of sending requests to `capacitor://localhost/api/...` and
 *      reporting an empty list; a 401 notifies subscribers and still rejects
 *      as a normal Response for the caller to handle.
 *
 * Going live against the real backend should only mean setting
 * VITE_API_BASE_URL and providing a TokenProvider (see docs/handoff).
 */
import { isNativeShell } from '@/native/runtime';
import { spreixLocal } from '@/lib/local';

export class ApiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiConfigError';
  }
}

export interface TokenProvider {
  /** The current access token, or null when signed out. */
  getToken(): Promise<string | null>;
  /**
   * Called once when the backend answers 401 to a request that carried `rejectedToken`. Resolves true
   * if it obtained a new token (the request is then retried once), false if the session is
   * over. Optional: a provider with a fixed token has nothing to refresh.
   */
  refreshAfterUnauthorized?(rejectedToken: string): Promise<boolean>;
}

let tokenProvider: TokenProvider | null = null;
const unauthorizedListeners = new Set<() => void>();

export function setTokenProvider(provider: TokenProvider | null): void {
  tokenProvider = provider;
}

/** Called whenever the backend answers 401 to an authenticated /api request. */
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

export function apiBaseUrl(): string {
  // Spreix Local: the backend is the desktop app itself
  const local = spreixLocal();
  if (local) return local.apiBase;
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  return raw.trim().replace(/\/+$/, '');
}

/** `/api` or `/api/...`, but not `/apix` and not protocol-relative `//host`. */
function isApiPath(input: string): boolean {
  return input === '/api' || input.startsWith('/api/') || input.startsWith('/api?');
}

function resolveBase(target: string): string {
  const base = apiBaseUrl();
  if (!base && isNativeShell()) {
    throw new ApiConfigError(
      `VITE_API_BASE_URL is not set, so "${target}" has no server to reach. ` +
        'Set it at build time (see .env.example).',
    );
  }
  return base;
}

/**
 * For the token endpoints themselves (sign-in code exchange, refresh): same base URL and the same
 * "never leaves our API" rule, but no Authorization header and no cookies, and no refresh-on-401
 * (a 401 here is the answer, not a reason to retry).
 */
export async function apiFetchAnonymous(path: string, init: RequestInit = {}): Promise<Response> {
  if (!isApiPath(path)) throw new TypeError(`apiFetchAnonymous only accepts /api paths, got "${path}"`);
  return fetch(`${resolveBase(path)}${path}`, { ...init, credentials: 'omit' });
}

export async function apiFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  const target = typeof input === 'string' ? input : input.toString();
  if (!isApiPath(target)) {
    // Absolute URL or non-API path: not ours, so no base URL and no credentials.
    return fetch(input, init);
  }

  const base = resolveBase(target);
  const send = async (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${base}${target}`, {
      ...init,
      headers,
      // With a bearer token the cookie jar must not also be sent; on the web
      // dev server without one, the session cookie is the only credential.
      credentials: token ? 'omit' : 'include',
    });
  };

  const token = (await tokenProvider?.getToken()) ?? null;
  let response = await send(token);

  if (response.status === 401 && token) {
    // The access token may simply have expired: refresh once and retry once. Only if that fails
    // (or there is nothing to refresh with) is the session over.
    const refreshed = (await tokenProvider?.refreshAfterUnauthorized?.(token)) ?? false;
    if (refreshed) {
      const next = (await tokenProvider?.getToken()) ?? null;
      if (next) response = await send(next);
    }
    if (response.status === 401) unauthorizedListeners.forEach((l) => l());
  }
  return response;
}
