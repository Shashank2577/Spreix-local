/**
 * Stand-in for `next/navigation` over React Router (hash routing; see
 * app-shell/routes.tsx). Covers exactly what the v2 code imports:
 * useRouter, usePathname, useSearchParams, useParams, redirect, notFound.
 */
import { useMemo } from 'react';
import { useLocation, useNavigate, useParams as useRouterParams, useSearchParams as useRouterSearchParams } from 'react-router-dom';

export function useRouter() {
  const navigate = useNavigate();
  return useMemo(
    () => ({
      // Next's second argument ({ scroll }) controls scroll restoration; React Router's hash routing has none to tune.
      push: (to: string, _options?: { scroll?: boolean }) => navigate(to),
      replace: (to: string, _options?: { scroll?: boolean }) => navigate(to, { replace: true }),
      back: () => navigate(-1),
      forward: () => navigate(1),
      prefetch: (_to: string) => {},
      // Next's refresh() re-renders server components. There are none here;
      // callers that need fresh data invalidate their React Query keys. This
      // throws so a ported call site is found, not silently ignored.
      refresh: () => {
        throw new Error('router.refresh() has no equivalent in the static bundle; invalidate the relevant React Query key instead.');
      },
    }),
    [navigate],
  );
}

export function usePathname(): string {
  return useLocation().pathname;
}

export function useSearchParams(): URLSearchParams {
  return useRouterSearchParams()[0];
}

export function useParams<T extends Record<string, string | undefined> = Record<string, string>>(): T {
  return useRouterParams() as T;
}

export class NotFoundError extends Error {
  constructor() {
    super('NEXT_NOT_FOUND');
    this.name = 'NotFoundError';
  }
}
export class RedirectError extends Error {
  constructor(readonly to: string) {
    super(`NEXT_REDIRECT:${to}`);
    this.name = 'RedirectError';
  }
}

/** Thrown during render; app-shell/RouteErrorBoundary turns it into the 404 / a navigation. */
export function notFound(): never {
  throw new NotFoundError();
}
export function redirect(to: string): never {
  throw new RedirectError(to);
}
