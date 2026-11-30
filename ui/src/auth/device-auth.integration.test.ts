// @vitest-environment node
/**
 * The real DeviceAuth against the real mock server (which verifies PKCE, spends codes, rotates
 * refresh tokens and revokes a family on reuse). Proves the client and the contract agree.
 */
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { createMockServer } from '../../mock-server/server.mjs';
import { DeviceAuth } from '@/auth/device-auth';
import { createMemoryStore, type SecretStore } from '@/auth/secret-store';

let server: ReturnType<typeof createMockServer> | undefined;
afterEach(() => server?.close());

async function boot(options: { accessTtlSeconds?: number; now?: () => number } = {}) {
  server = createMockServer(options);
  await new Promise<void>((r) => server!.listen(0, r));
  const base = `http://localhost:${(server!.address() as AddressInfo).port}`;
  const client = (store: SecretStore = createMemoryStore(), now?: () => number) => {
    let opened = '';
    const auth = new DeviceAuth({
      store, now,
      fetchAnonymous: (path, init) => fetch(base + path, init),
      revokeRemote: async (t) => (await fetch(`${base}/api/auth/device/current`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } })).ok,
      openExternal: async (u) => void (opened = u),
      webOrigin: () => base, redirectUri: () => 'com.spreix.notetaker://auth', platform: 'android', appVersion: '0.1.0',
    });
    /** Plays the browser: follow the start URL, take the redirect it issues. */
    const browser = async () => (await fetch(opened, { redirect: 'manual' })).headers.get('location')!;
    return { auth, browser, store };
  };
  const api = (token: string | null) => fetch(`${base}/api/recordings`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { base, client, api };
}

describe('DeviceAuth against the contract mock', () => {
  it('signs in end to end and the resulting token is accepted by the API', async () => {
    const { client, api } = await boot();
    const c = client();
    await c.auth.beginSignIn();
    const user = await c.auth.completeSignIn(await c.browser());
    expect(user.email).toBe('priya@example.test');
    expect((await api(await c.auth.getToken())).status).toBe(200);
  });

  it('refreshes an expired access token transparently', async () => {
    let t = Date.now();
    const { client, api } = await boot({ accessTtlSeconds: 900, now: () => t });
    const c = client(createMemoryStore(), () => t);
    await c.auth.beginSignIn();
    await c.auth.completeSignIn(await c.browser());
    const first = await c.auth.getToken();
    t += 900_000;
    const second = await c.auth.getToken();
    expect(second).not.toBe(first);
    expect((await api(second)).status).toBe(200);
    expect((await api(first)).status).toBe(401); // the server really did expire it
  });

  it('is signed out when the server revokes the family because a spent refresh token was replayed', async () => {
    let t = Date.now();
    const { client, api } = await boot({ now: () => t });
    const store = createMemoryStore();
    const phone = client(store, () => t);
    await phone.auth.beginSignIn();
    await phone.auth.completeSignIn(await phone.browser());
    const stolen = (await store.get('spreix.auth.refresh'))!;
    t += 900_000;
    await phone.auth.getToken(); // legitimate rotation spends `stolen`
    t += 11_000; // past the server's 10 s 'parallel refresh' grace
    // An attacker (or a restored backup) replays the spent token from another client:
    const thief = client(createMemoryStore(), () => t);
    await thief.store.set('spreix.auth.refresh', stolen);
    expect(await thief.auth.getToken()).toBeNull();
    // ...and the legitimate device's session is dead too, as designed.
    t += 900_000;
    expect(await phone.auth.getToken()).toBeNull();
    expect(await phone.auth.isSignedIn()).toBe(false);
    expect((await api('anything')).status).toBe(401);
  });

  it('a replay inside the 10 s grace is a parallel refresh: nobody is signed out and the legitimate device keeps working', async () => {
    let t = Date.now();
    const { client, api } = await boot({ now: () => t });
    const store = createMemoryStore();
    const phone = client(store, () => t);
    await phone.auth.beginSignIn();
    await phone.auth.completeSignIn(await phone.browser());
    const spent = (await store.get('spreix.auth.refresh'))!;
    t += 900_000;
    await phone.auth.getToken(); // rotates, spending `spent`
    const second = client(createMemoryStore(), () => t); // e.g. a second window that read the old token just before
    await second.store.set('spreix.auth.refresh', spent);
    expect(await second.auth.getToken()).toBeNull(); // superseded: not an answer, but also not a revocation
    expect(await second.auth.isSignedIn()).toBe(true); // it keeps its stored token to retry later
    t += 900_000;
    const token = await phone.auth.getToken(); // the legitimate device is unaffected
    expect(token).not.toBeNull();
    expect((await api(token)).status).toBe(200);
  });

  it('signOut revokes the server session so the old access token stops working', async () => {
    const { client, api } = await boot();
    const c = client();
    await c.auth.beginSignIn();
    await c.auth.completeSignIn(await c.browser());
    const token = (await c.auth.getToken())!;
    expect(await c.auth.signOut()).toEqual({ remoteRevoked: true });
    expect((await api(token)).status).toBe(401);
  });
});
