/**
 * Native sign-in: OAuth 2.0 authorization code + PKCE through the system browser, access token in
 * memory, rotating refresh token in secure storage. Protocol: docs/handoff/backend-changes.md §1.
 *
 * Failure rules (this file is where "looks signed in, is not" bugs would live):
 *  - a rejected refresh (invalid_grant) ends the session: everything is cleared and listeners hear it;
 *  - a network failure or 5xx during refresh does NOT end the session (being offline is not being
 *    signed out); the caller gets the stale token / a false and the next call tries again;
 *  - concurrent refreshes share one request (single flight). With rotating refresh tokens a second
 *    parallel refresh would replay a spent token, which the server treats as theft and revokes;
 *  - callbacks are validated: state must match a pending sign-in that is consumed before the exchange.
 */
import type { TokenProvider } from '@/lib/http';
import { constantTimeEqual, newCodeVerifier, newState, s256Challenge } from '@/auth/pkce';
import type { SecretStore } from '@/auth/secret-store';

export type AuthErrorCode = 'no_pending' | 'state_mismatch' | 'denied' | 'invalid_callback' | 'exchange_failed' | 'network';

export class AuthError extends Error {
  constructor(message: string, readonly code: AuthErrorCode) {
    super(message);
    this.name = 'AuthError';
  }
}

export interface SessionUser {
  userId: string;
  email?: string;
  name?: string | null;
  avatarUrl?: string | null;
}

export type AuthEvent = { type: 'signedIn'; user: SessionUser } | { type: 'signedOut'; reason: 'user' | 'refresh_rejected' | 'server_rejected' };

export interface DeviceAuthDeps {
  store: SecretStore;
  /** POSTs to /api/auth/device/* without credentials (apiFetchAnonymous). */
  fetchAnonymous: (path: string, init?: RequestInit) => Promise<Response>;
  /** Authenticated best-effort call used only by signOut() to revoke the server session. */
  revokeRemote: (accessToken: string) => Promise<boolean>;
  openExternal: (url: string) => Promise<void>;
  /** Public origin hosting /api/auth/device/start. */
  webOrigin: () => string;
  /** Where the sign-in page sends the user back: the app's custom scheme, or a loopback URL in dev. */
  redirectUri: () => string;
  platform: string;
  appVersion: string;
  now?: () => number;
}

const REFRESH_KEY = 'spreix.auth.refresh';
const PENDING_KEY = 'spreix.auth.pending';
const PENDING_MAX_AGE_MS = 10 * 60_000;
/** Treat a token as expired this long before it really is, so a request does not race the deadline. */
const EXPIRY_SKEW_MS = 30_000;

type RefreshOutcome = 'ok' | 'rejected' | 'unavailable';

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  user: SessionUser;
}

export class DeviceAuth implements TokenProvider {
  private access: { token: string; expiresAt: number } | null = null;
  private refreshing: Promise<RefreshOutcome> | null = null;
  private listeners = new Set<(e: AuthEvent) => void>();
  private readonly now: () => number;

  constructor(private readonly deps: DeviceAuthDeps) {
    this.now = deps.now ?? Date.now;
  }

  onChange(listener: (e: AuthEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private emit(e: AuthEvent) {
    this.listeners.forEach((l) => l(e));
  }

  async isSignedIn(): Promise<boolean> {
    return (await this.deps.store.get(REFRESH_KEY)) !== null;
  }

  /** Step 1: remember the PKCE secrets, then send the user to the system browser. */
  async beginSignIn(): Promise<void> {
    const verifier = newCodeVerifier();
    const state = newState();
    const redirectUri = this.deps.redirectUri(); // sent now AND echoed unchanged at the token exchange (RFC 6749 §4.1.3)
    await this.deps.store.set(PENDING_KEY, JSON.stringify({ state, verifier, redirectUri, createdAt: this.now() }));
    const url = new URL('/api/auth/device/start', this.deps.webOrigin());
    url.search = new URLSearchParams({
      code_challenge: await s256Challenge(verifier),
      code_challenge_method: 'S256',
      state,
      redirect_uri: redirectUri,
      platform: this.deps.platform,
    }).toString();
    await this.deps.openExternal(url.toString());
  }

  /** Step 2: the system browser returned to the app with `?code=…&state=…` (or `?error=…`). */
  async completeSignIn(callbackUrl: string): Promise<SessionUser> {
    let params: URLSearchParams;
    try {
      params = new URL(callbackUrl).searchParams;
    } catch {
      throw new AuthError('The sign-in callback was not a valid URL.', 'invalid_callback');
    }
    const raw = await this.deps.store.get(PENDING_KEY);
    await this.deps.store.remove(PENDING_KEY); // single use, whatever happens next
    if (params.get('error')) throw new AuthError(params.get('error_description') ?? `Sign-in was not completed (${params.get('error')}).`, 'denied');

    const pending = raw ? (JSON.parse(raw) as { state: string; verifier: string; redirectUri?: string; createdAt: number }) : null;
    if (!pending || this.now() - pending.createdAt > PENDING_MAX_AGE_MS) {
      throw new AuthError('No sign-in is waiting for this callback (it may have expired). Start again.', 'no_pending');
    }
    const code = params.get('code');
    const state = params.get('state');
    if (!code || !state) throw new AuthError('The sign-in callback is missing its code or state.', 'invalid_callback');
    if (!constantTimeEqual(state, pending.state)) throw new AuthError('The sign-in callback does not match the sign-in that was started.', 'state_mismatch');

    let res: Response;
    try {
      res = await this.deps.fetchAnonymous('/api/auth/device/token', jsonPost({
        grant_type: 'authorization_code', code, code_verifier: pending.verifier, redirect_uri: pending.redirectUri ?? this.deps.redirectUri(), platform: this.deps.platform, appVersion: this.deps.appVersion,
      }));
    } catch (e) {
      throw new AuthError(`Could not reach the server to finish signing in (${errText(e)}).`, 'network');
    }
    const body = (await res.json().catch(() => null)) as (TokenResponse & { error?: string; reason?: string }) | null;
    if (!res.ok || !body?.access_token || !body.refresh_token) {
      throw new AuthError(`The server refused the sign-in (${body?.reason ?? body?.error ?? `HTTP ${res.status}`}).`, 'exchange_failed');
    }
    await this.adopt(body);
    this.emit({ type: 'signedIn', user: body.user });
    return body.user;
  }

  async getToken(): Promise<string | null> {
    if (this.access && this.access.expiresAt - EXPIRY_SKEW_MS > this.now()) return this.access.token;
    if (!(await this.isSignedIn())) return null;
    const outcome = await this.refreshOnce();
    if (outcome === 'ok') return this.access?.token ?? null;
    if (outcome === 'unavailable') return this.access?.token ?? null; // offline: try the stale token, stay signed in
    return null;
  }

  /**
   * apiFetch got a 401 for `rejectedToken`. If another request already replaced that token, there is
   * nothing to do; otherwise refresh (shared with any other caller).
   */
  async refreshAfterUnauthorized(rejectedToken?: string): Promise<boolean> {
    if (rejectedToken && this.access && this.access.token !== rejectedToken) return true;
    return (await this.refreshOnce()) === 'ok';
  }

  /** Ends the session on this device. Returns whether the server confirmed the revocation. */
  async signOut(): Promise<{ remoteRevoked: boolean }> {
    const token = this.access?.token ?? null;
    let remoteRevoked = false;
    if (token) {
      try {
        remoteRevoked = await this.deps.revokeRemote(token);
      } catch {
        remoteRevoked = false;
      }
    }
    await this.clear();
    this.emit({ type: 'signedOut', reason: 'user' });
    return { remoteRevoked };
  }

  /**
   * The server rejected even a freshly refreshed token (revoked from another device, user deleted,
   * ...). Ends the session locally; there is nothing left to revoke remotely.
   */
  async endSession(reason: 'server_rejected'): Promise<void> {
    if (!(await this.isSignedIn()) && !this.access) return;
    await this.clear();
    this.emit({ type: 'signedOut', reason });
  }

  private refreshOnce(): Promise<RefreshOutcome> {
    this.refreshing ??= this.refreshNow().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  private async refreshNow(): Promise<RefreshOutcome> {
    // At most two attempts: the second only when the server says a parallel refresh already rotated our token and the store holds the newer one.
    for (let attempt = 0; attempt < 2; attempt++) {
      const refreshToken = await this.deps.store.get(REFRESH_KEY);
      if (!refreshToken) return 'rejected';
      let res: Response;
      try {
        res = await this.deps.fetchAnonymous('/api/auth/device/token', jsonPost({ grant_type: 'refresh_token', refresh_token: refreshToken }));
      } catch {
        return 'unavailable';
      }
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as TokenResponse | null;
        if (!body?.access_token || !body.refresh_token) return 'unavailable'; // malformed: do not trust, do not sign out
        await this.adopt(body);
        return 'ok';
      }
      if (res.status === 400 || res.status === 401) {
        const reason = ((await res.json().catch(() => null)) as { reason?: string } | null)?.reason;
        if (reason === 'refresh_superseded') {
          // A parallel refresh (this app, another window, a crash-restart) already rotated this token: the server's 10 s grace.
          // This is NOT a sign-out. If the store now holds a newer token, use it; otherwise try again on the next call.
          const current = await this.deps.store.get(REFRESH_KEY);
          if (current && current !== refreshToken) continue;
          return 'unavailable';
        }
        // refresh_reused (the whole session was revoked), revoked, unknown/expired token, user gone: the session is over.
        await this.clear();
        this.emit({ type: 'signedOut', reason: 'refresh_rejected' });
        return 'rejected';
      }
      return 'unavailable'; // 5xx, 429, ...
    }
    return 'unavailable';
  }

  /** Persist the new refresh token BEFORE exposing the new access token, so a crash cannot lose it. */
  private async adopt(t: TokenResponse): Promise<void> {
    await this.deps.store.set(REFRESH_KEY, t.refresh_token);
    this.access = { token: t.access_token, expiresAt: this.now() + t.expires_in * 1000 };
  }

  private async clear(): Promise<void> {
    this.access = null;
    await this.deps.store.remove(REFRESH_KEY);
    await this.deps.store.remove(PENDING_KEY);
  }
}

const jsonPost = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
