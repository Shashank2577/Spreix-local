import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { createMockServer } from './server.mjs';

const REDIRECT = 'com.spreix.notetaker://auth';
const challengeOf = (v: string) => createHash('sha256').update(v).digest('base64url');

async function boot(options: { accessTtlSeconds?: number; now?: () => number } = {}) {
  const server = createMockServer(options);
  await new Promise<void>((r) => server.listen(0, r));
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const start = async (verifier: string, redirectUri = REDIRECT, state = 'state-abc123') =>
    fetch(`${base}/api/auth/device/start?` + new URLSearchParams({ code_challenge: challengeOf(verifier), code_challenge_method: 'S256', state, redirect_uri: redirectUri, platform: 'android' }), { redirect: 'manual' });
  const token = (body: unknown) => fetch(`${base}/api/auth/device/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const codeFrom = async (verifier: string) => new URL((await start(verifier)).headers.get('location')!).searchParams.get('code')!;
  const signIn = async (verifier = 'v'.repeat(64)) => (await token({ grant_type: 'authorization_code', code: await codeFrom(verifier), code_verifier: verifier, redirect_uri: REDIRECT })).json();
  const me = (accessToken: string) => fetch(`${base}/api/recordings`, { headers: { Authorization: `Bearer ${accessToken}` } });
  return { server, base, start, token, codeFrom, signIn, me };
}

let current: Awaited<ReturnType<typeof boot>> | undefined;
afterEach(() => current?.server.close());

describe('device auth: authorization code + PKCE', () => {
  it('redirects the sign-in page to the app scheme with a code and the same state', async () => {
    current = await boot();
    const res = await current.start('a'.repeat(64), REDIRECT, 'state-xyz');
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.protocol).toBe('com.spreix.notetaker:');
    expect(loc.searchParams.get('state')).toBe('state-xyz');
    expect(loc.searchParams.get('code')).toMatch(/^sdc_/);
  });

  it('never redirects to a redirect_uri that is not on the allowlist (open-redirect guard)', async () => {
    current = await boot();
    for (const evil of ['https://evil.test/cb', 'com.evil.app://auth', 'http://localhost.evil.test/', 'javascript:alert(1)', 'not a url']) {
      const res = await current.start('a'.repeat(64), evil);
      expect(res.status, evil).toBe(400);
      expect((await res.json()).error.code, evil).toBe('E2013');
      expect(res.headers.get('location'), evil).toBeNull();
    }
  });

  it('requires S256 and a state', async () => {
    current = await boot();
    const res = await fetch(`${current.base}/api/auth/device/start?code_challenge=x&code_challenge_method=plain&state=s&redirect_uri=${encodeURIComponent(REDIRECT)}`, { redirect: 'manual' });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('E2014');
  });

  it('exchanges a valid code + verifier for an access token that works and a refresh token', async () => {
    current = await boot();
    const t = await current.signIn();
    expect(t).toMatchObject({ token_type: 'Bearer', expires_in: 900, user: { email: 'priya@example.test' } });
    expect(t.access_token).toMatch(/^sdt_/);
    expect(t.refresh_token).toMatch(/^sdr_/);
    expect((await current.me(t.access_token)).status).toBe(200);
  });

  it('rejects a wrong verifier (PKCE) and burns the code', async () => {
    current = await boot();
    const code = await current.codeFrom('v'.repeat(64));
    const bad = await current.token({ grant_type: 'authorization_code', code, code_verifier: 'w'.repeat(64) });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: 'invalid_grant', reason: 'pkce_mismatch' });
    const retry = await current.token({ grant_type: 'authorization_code', code, code_verifier: 'v'.repeat(64) });
    expect(retry.status).toBe(400); // the code is single use even after a failed attempt
  });

  it('rejects a code used twice', async () => {
    current = await boot();
    const v = 'v'.repeat(64);
    const code = await current.codeFrom(v);
    expect((await current.token({ grant_type: 'authorization_code', code, code_verifier: v, redirect_uri: REDIRECT })).status).toBe(200);
    expect((await current.token({ grant_type: 'authorization_code', code, code_verifier: v, redirect_uri: REDIRECT })).status).toBe(400);
  });

  it('rejects an expired code', async () => {
    let t = 1_000_000;
    current = await boot({ now: () => t });
    const v = 'v'.repeat(64);
    const code = await current.codeFrom(v);
    t += 61_000;
    expect((await current.token({ grant_type: 'authorization_code', code, code_verifier: v })).status).toBe(400);
  });
});

describe('device auth: access and refresh tokens', () => {
  it('rejects an expired access token with the same 401 as a missing one (production reveals nothing more)', async () => {
    let t = 1_000_000;
    current = await boot({ accessTtlSeconds: 900, now: () => t });
    const tokens = await current.signIn();
    t += 901_000;
    const res = await current.me(tokens.access_token);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: 'E2001', message: 'Authentication required' } }); // identical to any other 401 (the backend does not reveal why)
  });

  it('rotates the refresh token: the new pair works, the old refresh token is spent', async () => {
    current = await boot();
    const first = await current.signIn();
    const res = await current.token({ grant_type: 'refresh_token', refresh_token: first.refresh_token });
    expect(res.status).toBe(200);
    const second = await res.json();
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect((await current.me(second.access_token)).status).toBe(200);
  });

  it('a replay within 10 s of the rotation is a PARALLEL refresh (refresh_superseded): rejected without revoking; the newer token keeps working', async () => {
    let t = 1_000_000;
    current = await boot({ now: () => t });
    const first = await current.signIn();
    const second = await (await current.token({ grant_type: 'refresh_token', refresh_token: first.refresh_token })).json();
    t += 5_000;
    const replay = await current.token({ grant_type: 'refresh_token', refresh_token: first.refresh_token });
    expect(replay.status).toBe(400);
    expect(await replay.json()).toMatchObject({ error: 'invalid_grant', reason: 'refresh_superseded' });
    expect((await current.me(second.access_token)).status).toBe(200); // not revoked
    expect((await current.token({ grant_type: 'refresh_token', refresh_token: second.refresh_token })).status).toBe(200);
  });

  it('detects refresh-token reuse after the grace period and revokes the whole session family, including the newest tokens', async () => {
    let t = 1_000_000;
    current = await boot({ now: () => t });
    const first = await current.signIn();
    const second = await (await current.token({ grant_type: 'refresh_token', refresh_token: first.refresh_token })).json();
    t += 11_000;
    const replay = await current.token({ grant_type: 'refresh_token', refresh_token: first.refresh_token });
    expect(replay.status).toBe(400);
    expect(await replay.json()).toMatchObject({ error: 'invalid_grant', reason: 'refresh_reused' });
    expect((await current.me(second.access_token)).status).toBe(401);
    expect((await current.token({ grant_type: 'refresh_token', refresh_token: second.refresh_token })).status).toBe(400);
  });

  it('requires redirect_uri at the code exchange and it must equal the one used at authorize', async () => {
    current = await boot();
    const v = 'w'.repeat(64);
    const missing = await current.token({ grant_type: 'authorization_code', code: await current.codeFrom(v), code_verifier: v });
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({ error: 'invalid_grant', reason: 'redirect_mismatch' });
    const wrong = await current.token({ grant_type: 'authorization_code', code: await current.codeFrom(v), code_verifier: v, redirect_uri: 'com.spreix.notetaker://other' });
    expect(await wrong.json()).toMatchObject({ error: 'invalid_grant', reason: 'redirect_mismatch' });
  });

  it('rejects unknown refresh tokens and unsupported grants', async () => {
    current = await boot();
    expect((await current.token({ grant_type: 'refresh_token', refresh_token: 'nope' })).status).toBe(400); // RFC 6749: every grant failure is 400
    expect((await current.token({ grant_type: 'password', username: 'a', password: 'b' })).status).toBe(400);
  });

  it('revokes the device session on DELETE /api/auth/device/current', async () => {
    current = await boot();
    const t = await current.signIn();
    const del = await fetch(`${current.base}/api/auth/device/current`, { method: 'DELETE', headers: { Authorization: `Bearer ${t.access_token}` } });
    expect(del.status).toBe(200);
    expect((await current.me(t.access_token)).status).toBe(401);
  });
});
