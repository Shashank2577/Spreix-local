import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Browser } from '@capacitor/browser';
import * as runtime from '@/native/runtime';
import { spreixLocationHref, spreixNavigate, spreixOpen, spreixWebOrigin, WebOriginConfigError } from '@/native/web-links';

vi.mock('@capacitor/browser', () => ({ Browser: { open: vi.fn().mockResolvedValue(undefined) } }));

beforeEach(() => {
  vi.stubEnv('VITE_WEB_APP_URL', 'https://app.example.test/');
  vi.spyOn(runtime, 'isNativeShell').mockReturnValue(true);
  window.location.hash = '';
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.mocked(Browser.open).mockClear();
});

describe('spreixWebOrigin', () => {
  it('returns the configured web app origin without a trailing slash', () => {
    expect(spreixWebOrigin()).toBe('https://app.example.test');
  });
  it('throws in a native shell when it is not configured, instead of returning capacitor://localhost', () => {
    vi.stubEnv('VITE_WEB_APP_URL', '');
    expect(() => spreixWebOrigin()).toThrow(WebOriginConfigError);
  });
  it('falls back to the page origin in a plain browser', () => {
    vi.stubEnv('VITE_WEB_APP_URL', '');
    vi.spyOn(runtime, 'isNativeShell').mockReturnValue(false);
    expect(spreixWebOrigin()).toBe(window.location.origin);
  });
});

describe('spreixLocationHref', () => {
  it('rebuilds a path+query URL from the hash route', () => {
    window.location.hash = '#/v2/projects/p1?section=knowledge';
    const url = new URL(spreixLocationHref());
    expect(url.pathname).toBe('/v2/projects/p1');
    expect(url.searchParams.get('section')).toBe('knowledge');
  });
});

describe('spreixNavigate', () => {
  it('opens absolute URLs in the system browser', () => {
    spreixNavigate('https://checkout.stripe.test/session/1');
    expect(Browser.open).toHaveBeenCalledWith({ url: 'https://checkout.stripe.test/session/1' });
  });
  it('routes /login to the in-app sign-in screen, not the browser', () => {
    spreixNavigate('/login');
    expect(window.location.hash).toBe('#/signin');
    expect(Browser.open).not.toHaveBeenCalled();
  });
  it('opens other web-app paths on the real web origin', () => {
    spreixNavigate('/dashboard/admin');
    expect(Browser.open).toHaveBeenCalledWith({ url: 'https://app.example.test/dashboard/admin' });
  });
});

describe('spreixOpen', () => {
  it('opens a meeting link in the system browser', () => {
    spreixOpen('https://meet.example.test/abc');
    expect(Browser.open).toHaveBeenCalledWith({ url: 'https://meet.example.test/abc' });
  });
  it('throws on a missing URL instead of opening a blank window', () => {
    expect(() => spreixOpen(undefined)).toThrow(/without a URL/);
    expect(Browser.open).not.toHaveBeenCalled();
  });
});
