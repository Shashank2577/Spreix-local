/**
 * Stand-in for `next/link`, aliased in vite.config.ts. The ported v2 code uses
 * only `href`, `className`, children and passthrough anchor props (audited:
 * no prefetch/replace/scroll/legacyBehavior), so that is all this supports.
 * An unsupported Next-only prop is dropped, not silently honoured.
 */
import { forwardRef, type AnchorHTMLAttributes } from 'react';
import { Link as RouterLink } from 'react-router-dom';

type Href = string | { pathname?: string; query?: Record<string, string | number | undefined>; hash?: string };

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: Href;
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
}

export function hrefToString(href: Href): string {
  if (typeof href === 'string') return href;
  const query = Object.entries(href.query ?? {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${href.pathname ?? ''}${query ? `?${query}` : ''}${href.hash ? `#${href.hash.replace(/^#/, '')}` : ''}`;
}

const isExternal = (to: string) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(to);

const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { href, prefetch: _prefetch, scroll: _scroll, replace, children, ...rest },
  ref,
) {
  const to = hrefToString(href);
  if (isExternal(to)) {
    return (
      <a ref={ref} href={to} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <RouterLink ref={ref} to={to} replace={replace} {...rest}>
      {children}
    </RouterLink>
  );
});

export default Link;
