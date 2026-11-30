import { describe, expect, it, vi } from 'vitest';
import { AuthError, DeviceAuth, type AuthEvent, type DeviceAuthDeps } from '@/auth/device-auth';
import { s256Challenge } from '@/auth/pkce';
import { createMemoryStore } from '@/auth/secret-store';

const tokens = (n: number, extra = {}) => ({
  access_token: `acc${n}`, expires_in: 900, refresh_token: `ref${n}`, user: { userId: 'u1', email: 'priya@example.test' }, ...extra,
});
const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

function setup(responses: Array<Response | Error | (() => Promise<Response>)> = []) {
  let clock = 1_000_000;
  const store = createMemoryStore();
  const opened: string[] = [];
  const queue = [...responses];
  const fetchAnonymous = vi.fn(async (_path: string, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error('unexpected request');
    if (next instanceof Error) throw next;
    return typeof next === 'function' ? next() : next;
  });
  const deps: DeviceAuthDeps = {
    store, fetchAnonymous, revokeRemote: vi.fn(async () => true),
    openExternal: async (u) => void opened.push(u),
    webOrigin: () => 'https://app.example.test', redirectUri: () => 'com.spreix.notetaker://auth',
    platform: 'android', appVersion: '0.1.0', now: () => clock,
  };
  const auth = new DeviceAuth(deps);
  const events: AuthEvent[] = [];
  auth.onChange((e) => events.push(e));
  const bodyOf = (call: number) => JSON.parse(String(fetchAnonymous.mock.calls[call][1]?.body));
  return { auth, deps, store, opened, events, fetchAnonymous, bodyOf, tick: (ms: number) => (clock += ms) };
}

/** Starts a sign-in and returns the callback URL the browser would deliver. */
async function started(s: ReturnType<typeof setup>, code = 'code1') {
  await s.auth.beginSignIn();
  const state = new URL(s.opened[0]).searchParams.get('state')!;
  return { state, callback: `com.spreix.notetaker://auth?code=${code}&state=${state}` };
}

describe('beginSignIn', () => {
  it('opens the system browser at the start URL with S256 PKCE, state, redirect_uri and platform', async () => {
    const s = setup();
    await s.auth.beginSignIn();
    const url = new URL(s.opened[0]);
    expect(url.origin + url.pathname).toBe('https://app.example.test/api/auth/device/start');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe('com.spreix.notetaker://auth');
    expect(url.searchParams.get('platform')).toBe('android');
    expect(url.searchParams.get('state')!.length).toBeGreaterThanOrEqual(16);
  });
  it('sends a challenge that is the S256 of the verifier it later uses, and never sends the verifier itself', async () => {
    const s = setup([res(200, tokens(1))]);
    const { callback } = await started(s);
    const challenge = new URL(s.opened[0]).searchParams.get('code_challenge')!;
    expect(s.opened[0]).not.toContain('code_verifier');
    await s.auth.completeSignIn(callback);
    const { code_verifier } = s.bodyOf(0);
    expect(code_verifier.length).toBeGreaterThanOrEqual(43);
    expect(await s256Challenge(code_verifier)).toBe(challenge);
  });
  it('uses a fresh state and verifier every time', async () => {
    const s = setup();
    await s.auth.beginSignIn();
    await s.auth.beginSignIn();
    const states = s.opened.map((u) => new URL(u).searchParams.get('state'));
    expect(states[0]).not.toBe(states[1]);
  });
});

describe('completeSignIn', () => {
  it('exchanges the code, stores the refresh token, keeps the access token, and announces signedIn', async () => {
    const s = setup([res(200, tokens(1))]);
    const { callback } = await started(s);
    const user = await s.auth.completeSignIn(callback);
    expect(user.email).toBe('priya@example.test');
    expect(await s.auth.getToken()).toBe('acc1');
    expect(await s.store.get('spreix.auth.refresh')).toBe('ref1');
    expect(await s.auth.isSignedIn()).toBe(true);
    expect(s.events).toEqual([{ type: 'signedIn', user: expect.objectContaining({ userId: 'u1' }) }]);
    expect(s.bodyOf(0)).toMatchObject({ grant_type: 'authorization_code', code: 'code1', platform: 'android', appVersion: '0.1.0', redirect_uri: 'com.spreix.notetaker://auth' });
  });
  it('rejects a callback whose state does not match, without calling the server', async () => {
    const s = setup();
    await s.auth.beginSignIn();
    await expect(s.auth.completeSignIn('com.spreix.notetaker://auth?code=c&state=forged')).rejects.toMatchObject({ code: 'state_mismatch' });
    expect(s.fetchAnonymous).not.toHaveBeenCalled();
    expect(await s.auth.isSignedIn()).toBe(false);
  });
  it('rejects a callback when no sign-in was started', async () => {
    const s = setup();
    await expect(s.auth.completeSignIn('com.spreix.notetaker://auth?code=c&state=s')).rejects.toMatchObject({ code: 'no_pending' });
  });
  it('consumes the pending sign-in so a replayed callback is rejected', async () => {
    const s = setup([res(200, tokens(1))]);
    const { callback } = await started(s);
    await s.auth.completeSignIn(callback);
    await expect(s.auth.completeSignIn(callback)).rejects.toMatchObject({ code: 'no_pending' });
  });
  it('rejects a sign-in that has been waiting more than 10 minutes', async () => {
    const s = setup();
    const { callback } = await started(s);
    s.tick(10 * 60_000 + 1);
    await expect(s.auth.completeSignIn(callback)).rejects.toMatchObject({ code: 'no_pending' });
  });
  it('turns an error callback into AuthError("denied") with the server message', async () => {
    const s = setup();
    await s.auth.beginSignIn();
    await expect(s.auth.completeSignIn('com.spreix.notetaker://auth?error=access_denied&error_description=Nope')).rejects.toMatchObject({ code: 'denied', message: 'Nope' });
  });
  it('rejects garbage and incomplete callbacks', async () => {
    const s = setup();
    await expect(s.auth.completeSignIn('not a url')).rejects.toMatchObject({ code: 'invalid_callback' });
    await s.auth.beginSignIn();
    await expect(s.auth.completeSignIn('com.spreix.notetaker://auth?state=x')).rejects.toMatchObject({ code: 'invalid_callback' });
  });
  it('reports a refused exchange with the server reason and leaves the user signed out', async () => {
    const s = setup([res(400, { error: 'invalid_grant', reason: 'pkce_mismatch' })]);
    const { callback } = await started(s);
    const err = await s.auth.completeSignIn(callback).catch((e) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect(err).toMatchObject({ code: 'exchange_failed' });
    expect(err.message).toContain('pkce_mismatch');
    expect(await s.auth.isSignedIn()).toBe(false);
  });
  it('reports a network failure as such', async () => {
    const s = setup([new Error('offline')]);
    const { callback } = await started(s);
    await expect(s.auth.completeSignIn(callback)).rejects.toMatchObject({ code: 'network' });
  });
  it('does not accept a 200 without tokens', async () => {
    const s = setup([res(200, { user: {} })]);
    const { callback } = await started(s);
    await expect(s.auth.completeSignIn(callback)).rejects.toMatchObject({ code: 'exchange_failed' });
    expect(await s.auth.isSignedIn()).toBe(false);
  });
});

describe('tokens and refresh', () => {
  async function signedIn(extra: Array<Response | Error> = []) {
    const s = setup([res(200, tokens(1)), ...extra]);
    await s.auth.completeSignIn((await started(s)).callback);
    return s;
  }
  it('returns null when signed out and never calls the server', async () => {
    const s = setup();
    expect(await s.auth.getToken()).toBeNull();
    expect(s.fetchAnonymous).not.toHaveBeenCalled();
  });
  it('serves the access token without a request while it is fresh, and refreshes (rotating) when it is about to expire', async () => {
    const s = await signedIn([res(200, tokens(2))]);
    expect(await s.auth.getToken()).toBe('acc1');
    expect(s.fetchAnonymous).toHaveBeenCalledTimes(1); // only the sign-in exchange
    s.tick(900_000 - 29_000); // inside the 30 s skew
    expect(await s.auth.getToken()).toBe('acc2');
    expect(s.bodyOf(1)).toEqual({ grant_type: 'refresh_token', refresh_token: 'ref1' });
    expect(await s.store.get('spreix.auth.refresh')).toBe('ref2');
  });
  it('shares ONE refresh request between concurrent callers (a second would replay a spent token)', async () => {
    let release!: (r: Response) => void;
    const gate = new Promise<Response>((r) => (release = r));
    const s = await signedIn([gate as unknown as Response]);
    s.tick(900_000);
    const calls = Promise.all([s.auth.getToken(), s.auth.getToken(), s.auth.getToken(), s.auth.refreshAfterUnauthorized()]);
    await Promise.resolve();
    release(res(200, tokens(2)));
    const out = await calls;
    expect(out.slice(0, 3)).toEqual(['acc2', 'acc2', 'acc2']);
    expect(out[3]).toBe(true);
    expect(s.fetchAnonymous).toHaveBeenCalledTimes(2); // sign-in + exactly one refresh
  });
  it('ends the session, clears storage and announces it when the refresh is rejected (invalid_grant)', async () => {
    const s = await signedIn([res(401, { error: 'invalid_grant', reason: 'refresh_reused' })]);
    s.tick(900_000);
    expect(await s.auth.getToken()).toBeNull();
    expect(await s.auth.isSignedIn()).toBe(false);
    expect(await s.store.get('spreix.auth.refresh')).toBeNull();
    expect(s.events.at(-1)).toEqual({ type: 'signedOut', reason: 'refresh_rejected' });
  });
  it('refresh_superseded is NOT a sign-out: with a newer stored token it retries once with it', async () => {
    const s = await signedIn([res(200, tokens(3))]);
    s.tick(900_000);
    // another window rotated the token while ours was in flight: the store already holds the newer one
    s.fetchAnonymous.mockImplementationOnce(async () => { await s.store.set('spreix.auth.refresh', 'ref-from-other-window'); return res(400, { error: 'invalid_grant', reason: 'refresh_superseded' }); });
    expect(await s.auth.getToken()).toBe('acc3');
    expect(s.bodyOf(2)).toEqual({ grant_type: 'refresh_token', refresh_token: 'ref-from-other-window' });
    expect(await s.auth.isSignedIn()).toBe(true);
    expect(s.events.some((e) => e.type === 'signedOut')).toBe(false);
  });
  it('refresh_superseded with no newer stored token keeps the session and the stale access token, to be retried later', async () => {
    const s = await signedIn([res(400, { error: 'invalid_grant', reason: 'refresh_superseded' }), res(200, tokens(2))]);
    s.tick(900_000);
    expect(await s.auth.getToken()).toBe('acc1');
    expect(await s.auth.isSignedIn()).toBe(true);
    expect(await s.store.get('spreix.auth.refresh')).toBe('ref1');
    expect(s.events.some((e) => e.type === 'signedOut')).toBe(false);
    expect(await s.auth.getToken()).toBe('acc2'); // the next call refreshes normally
  });
  it('stays signed in when the network is down: no sign-out, the stale token is returned, and the next call retries', async () => {
    const s = await signedIn([new Error('offline'), res(200, tokens(2))]);
    s.tick(900_000);
    expect(await s.auth.getToken()).toBe('acc1');
    expect(await s.auth.isSignedIn()).toBe(true);
    expect(s.events.some((e) => e.type === 'signedOut')).toBe(false);
    expect(await s.auth.getToken()).toBe('acc2');
  });
  it.each([500, 503, 429])('stays signed in on HTTP %i during refresh', async (status) => {
    const s = await signedIn([res(status)]);
    s.tick(900_000);
    await s.auth.getToken();
    expect(await s.auth.isSignedIn()).toBe(true);
    expect(s.events.some((e) => e.type === 'signedOut')).toBe(false);
  });
  it('stays signed in when a refresh answers 200 with garbage, and does not adopt it', async () => {
    const s = await signedIn([res(200, { nothing: true })]);
    s.tick(900_000);
    expect(await s.auth.getToken()).toBe('acc1');
    expect(await s.store.get('spreix.auth.refresh')).toBe('ref1');
  });
  it('refreshAfterUnauthorized does nothing when another request already replaced the rejected token', async () => {
    const s = await signedIn([res(200, tokens(2))]);
    s.tick(900_000);
    await s.auth.getToken(); // acc2 now
    expect(await s.auth.refreshAfterUnauthorized('acc1')).toBe(true);
    expect(s.fetchAnonymous).toHaveBeenCalledTimes(2); // no third request
  });
  it('refreshAfterUnauthorized refreshes when the rejected token is the current one', async () => {
    const s = await signedIn([res(200, tokens(2))]);
    expect(await s.auth.refreshAfterUnauthorized('acc1')).toBe(true);
    expect(await s.auth.getToken()).toBe('acc2');
  });
});

describe('signOut', () => {
  it('revokes on the server, clears local state and announces it', async () => {
    const s = setup([res(200, tokens(1))]);
    await s.auth.completeSignIn((await started(s)).callback);
    expect(await s.auth.signOut()).toEqual({ remoteRevoked: true });
    expect(s.deps.revokeRemote).toHaveBeenCalledWith('acc1');
    expect(await s.auth.isSignedIn()).toBe(false);
    expect(await s.auth.getToken()).toBeNull();
    expect(s.events.at(-1)).toEqual({ type: 'signedOut', reason: 'user' });
  });
  it('still signs out locally, and says so, when the server cannot be reached', async () => {
    const s = setup([res(200, tokens(1))]);
    vi.mocked(s.deps.revokeRemote).mockRejectedValue(new Error('offline'));
    await s.auth.completeSignIn((await started(s)).callback);
    expect(await s.auth.signOut()).toEqual({ remoteRevoked: false });
    expect(await s.auth.isSignedIn()).toBe(false);
  });
});
