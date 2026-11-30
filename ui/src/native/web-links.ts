/**
 * Everything the ported v2 code does with `window.location` that assumed "the page is served
 * by the Spreix web server at its own origin". sync-from-main.mjs rewrites those call sites to
 * these helpers:
 *
 *   window.location.origin          → spreixWebOrigin()
 *   new URL(window.location.href)   → new URL(spreixLocationHref())
 *   window.location.href = X / .assign(X) → spreixNavigate(X)
 *   window.open(url, '_blank')      → spreixOpen(url)
 *
 * (window.location.reload() is left alone: it is correct under any router.)
 */
import { Browser } from '@capacitor/browser';
import { isNativeShell } from '@/native/runtime';

export class WebOriginConfigError extends Error {
  constructor() {
    super(
      'VITE_WEB_APP_URL is not set. Share links and OAuth redirects must point at the real Spreix web app ' +
        '(e.g. https://app.spreix.xyz), not at the app\'s own capacitor:// origin.',
    );
    this.name = 'WebOriginConfigError';
  }
}

/** The public origin of the Spreix web app. */
export function spreixWebOrigin(): string {
  const configured = ((import.meta.env.VITE_WEB_APP_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (isNativeShell()) throw new WebOriginConfigError();
  return window.location.origin; // browser dev: the page IS the web app
}

/**
 * The current location as the Next app would see it: `<origin>/v2/projects/p1?section=x`. Under
 * hash routing the real pathname is always `/` and the route lives after the `#`.
 */
export function spreixLocationHref(): string {
  const route = window.location.hash.replace(/^#/, '');
  return `${window.location.origin}${route.startsWith('/') ? route : `/${route}`}`;
}

/** Path the app handles itself when the web app would have sent the user to its /login. */
export const APP_SIGN_IN_ROUTE = '/signin';

export async function openExternal(url: string): Promise<void> {
  if (isNativeShell()) {
    await Browser.open({ url });
  } else {
    window.location.href = url; // web: same as the original behaviour
  }
}

/** Replacement for `window.open(url, '_blank')`: a meeting link belongs in the system browser, not in a WebView popup. */
export function spreixOpen(url: string | undefined): void {
  // window.open(undefined) would silently open a blank window; a missing link is a bug to surface.
  if (!url) throw new Error('spreixOpen was called without a URL');
  void openExternal(url);
}

/**
 * Replacement for `window.location.href = X` / `.assign(X)`.
 *  - an absolute http(s) URL (OAuth consent, Stripe checkout) opens in the system browser;
 *  - `/login` becomes the app's own sign-in route;
 *  - any other absolute path belongs to the web app, so it opens there in the system browser.
 */
export function spreixNavigate(target: string): void {
  if (/^https?:\/\//i.test(target)) return void openExternal(target);
  if (target === '/login' || target.startsWith('/login?')) {
    window.location.hash = `#${APP_SIGN_IN_ROUTE}`;
    return;
  }
  void openExternal(`${spreixWebOrigin()}${target.startsWith('/') ? '' : '/'}${target}`);
}
