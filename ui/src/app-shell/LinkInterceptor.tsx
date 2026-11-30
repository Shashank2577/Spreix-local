import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { spreixNavigate } from '@/native/web-links';

/**
 * The ported v2 code contains a few raw `<a href="/v2/...">` anchors (the Next app handles them
 * as ordinary full-page navigations). In a bundled app a full navigation to `/v2/...` leaves the
 * app's own document, so root-relative clicks are caught here instead:
 *   - `/v2...`  → in-app navigation
 *   - any other root-relative path (`/api/docs/...`, `/dashboard/...`, `/login`) → spreixNavigate
 *     (web app in the system browser, or the app's own sign-in for /login).
 * Absolute URLs, modified clicks, downloads and target=_blank are left to the platform.
 */
export function shouldIntercept(event: MouseEvent, anchor: HTMLAnchorElement | null): string | null {
  if (!anchor || event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  if (anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return null;
  const href = anchor.getAttribute('href');
  if (!href || !href.startsWith('/') || href.startsWith('//')) return null;
  return href;
}

export function LinkInterceptor() {
  const navigate = useNavigate();
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a') as HTMLAnchorElement | null;
      const href = shouldIntercept(event, anchor);
      if (!href) return;
      event.preventDefault();
      if (href === '/v2' || href.startsWith('/v2/') || href.startsWith('/v2?')) navigate(href === '/v2' ? '/v2/home' : href);
      else spreixNavigate(href);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [navigate]);
  return null;
}
