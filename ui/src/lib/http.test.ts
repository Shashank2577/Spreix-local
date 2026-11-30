import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiConfigError, apiFetch, apiFetchAnonymous, onUnauthorized, setTokenProvider } from '@/lib/http';
import * as runtime from '@/native/runtime';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/');
  vi.spyOn(runtime, 'isNativeShell').mockReturnValue(false);
  setTokenProvider(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const lastCall = () => {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  return { url: url as string, init: init as RequestInit, headers: new Headers(init.headers) };
};

describe('apiFetch', () => {
  it('prefixes the base URL (trailing slash trimmed) onto /api paths', async () => {
    await apiFetch('/api/recordings?limit=5');
    expect(lastCall().url).toBe('https://api.example.test/api/recordings?limit=5');
  });

  it('attaches the bearer token to /api paths and drops cookies', async () => {
    setTokenProvider({ getToken: async () => 'tok_123' });
    await apiFetch('/api/stats/dashboard');
    const { headers, init } = lastCall();
    expect(headers.get('Authorization')).toBe('Bearer tok_123');
    expect(init.credentials).toBe('omit');
  });

  it('sends cookies, not a bearer header, when there is no token', async () => {
    await apiFetch('/api/auth/session');
    const { headers, init } = lastCall();
    expect(headers.has('Authorization')).toBe(false);
    expect(init.credentials).toBe('include');
  });

  it('never sends the token or the base URL to an absolute URL', async () => {
    setTokenProvider({ getToken: async () => 'tok_123' });
    await apiFetch('https://bucket.s3.amazonaws.com/x?sig=1', { method: 'PUT' });
    const { url, init } = lastCall();
    expect(url).toBe('https://bucket.s3.amazonaws.com/x?sig=1');
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
  });

  it('does not treat /apix or protocol-relative //host as API paths', async () => {
    setTokenProvider({ getToken: async () => 'tok_123' });
    await apiFetch('/apix/thing');
    expect(lastCall().url).toBe('/apix/thing');
    await apiFetch('//evil.test/api/x');
    expect(lastCall().url).toBe('//evil.test/api/x');
  });

  it('throws ApiConfigError in a native shell with no base URL instead of sending the request', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.spyOn(runtime, 'isNativeShell').mockReturnValue(true);
    await expect(apiFetch('/api/recordings')).rejects.toBeInstanceOf(ApiConfigError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('notifies subscribers on a 401 to an authenticated request, and still returns the response', async () => {
    setTokenProvider({ getToken: async () => 'tok_123' });
    fetchMock.mockResolvedValue(new Response('{}', { status: 401 }));
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    const res = await apiFetch('/api/recordings');
    expect(res.status).toBe(401);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    await apiFetch('/api/recordings');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not report a 401 as sign-out when no token was sent', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 401 }));
    const listener = vi.fn();
    onUnauthorized(listener);
    await apiFetch('/api/auth/session');
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('refresh on 401', () => {
  const unauthorized = () => new Response('{}', { status: 401 });
  const ok = () => new Response('{}', { status: 200 });

  it('refreshes once, retries once with the new token, and does not report sign-out when the retry works', async () => {
    let token = 'old';
    const refresh = vi.fn(async () => { token = 'new'; return true; });
    setTokenProvider({ getToken: async () => token, refreshAfterUnauthorized: refresh });
    fetchMock.mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(ok());
    const listener = vi.fn();
    onUnauthorized(listener);
    const res = await apiFetch('/api/recordings');
    expect(res.status).toBe(200);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Headers(fetchMock.mock.calls[1][1].headers).get('Authorization')).toBe('Bearer new');
    expect(listener).not.toHaveBeenCalled();
  });

  it('reports sign-out when the refresh fails, without retrying', async () => {
    setTokenProvider({ getToken: async () => 'old', refreshAfterUnauthorized: async () => false });
    fetchMock.mockResolvedValue(unauthorized());
    const listener = vi.fn();
    onUnauthorized(listener);
    const res = await apiFetch('/api/recordings');
    expect(res.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('reports sign-out when the retry is rejected too, and never refreshes twice for one request', async () => {
    const refresh = vi.fn(async () => true);
    setTokenProvider({ getToken: async () => 'tok', refreshAfterUnauthorized: refresh });
    fetchMock.mockResolvedValue(unauthorized());
    const listener = vi.fn();
    onUnauthorized(listener);
    expect((await apiFetch('/api/recordings')).status).toBe(401);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not try to refresh when the provider has no refresh capability', async () => {
    setTokenProvider({ getToken: async () => 'fixed' });
    fetchMock.mockResolvedValue(unauthorized());
    const listener = vi.fn();
    onUnauthorized(listener);
    await apiFetch('/api/recordings');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('apiFetchAnonymous', () => {
  it('sends no Authorization header and no cookies, to the base URL', async () => {
    setTokenProvider({ getToken: async () => 'tok' });
    await apiFetchAnonymous('/api/auth/device/token', { method: 'POST' });
    const { url, init, headers } = lastCall();
    expect(url).toBe('https://api.example.test/api/auth/device/token');
    expect(headers.has('Authorization')).toBe(false);
    expect(init.credentials).toBe('omit');
  });
  it('refuses non-API paths so it cannot be pointed at a third party', async () => {
    await expect(apiFetchAnonymous('https://evil.test/x')).rejects.toThrow(TypeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not retry or refresh on 401', async () => {
    const refresh = vi.fn(async () => true);
    setTokenProvider({ getToken: async () => 'tok', refreshAfterUnauthorized: refresh });
    fetchMock.mockResolvedValue(new Response('{}', { status: 401 }));
    expect((await apiFetchAnonymous('/api/auth/device/token', { method: 'POST' })).status).toBe(401);
    expect(refresh).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
