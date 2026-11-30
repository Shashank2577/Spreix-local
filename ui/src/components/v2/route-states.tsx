'use client';

/**
 * Route-level loading / error / not-found states for the /v2 app.
 *
 * Rendered by app/v2/{loading,error,not-found}.tsx inside the v2 layout, and
 * they draw the normal PageShell (sidebar, topbar, ⌘K) around themselves, so
 * a failed or slow page never strands the user on a bare screen with no way
 * to navigate — the sidebar still works.
 */

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Compass, RotateCw } from 'lucide-react';
import { PageShell } from './page-shell';
import { PageSkeleton } from './loading-skeletons';
import { EmptyState } from './empty-state';
import { useV2UserContext } from './UserContext';

function useShellUser() {
  const { name, email, imageUrl } = useV2UserContext();
  return {
    name: name || email,
    email,
    avatarUrl: imageUrl || undefined,
    onSettings: () => {},
  };
}

export function V2RouteLoading() {
  const user = useShellUser();
  return (
    <PageShell user={user} title="Loading…">
      <div role="status" aria-live="polite" aria-label="Loading">
        <PageSkeleton />
      </div>
    </PageShell>
  );
}

export function V2RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const user = useShellUser();

  useEffect(() => {
    // Server-side errors are already reported by instrumentation; this makes a
    // client-side throw visible in the console with the digest support needs.
    console.error('[v2] route error', error.digest ?? '', error);
  }, [error]);

  return (
    <PageShell user={user} title="Something went wrong">
      <EmptyState
        icon={AlertTriangle}
        title="This page hit an error"
        description={
          error.digest
            ? `Try again — if it keeps happening, contact support with reference ${error.digest}.`
            : 'Try again — if it keeps happening, contact support.'
        }
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-md)] bg-[var(--accent)] px-3 text-[13px] font-medium text-[var(--on-accent)] hover:opacity-90"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
            <Link
              href="/v2/home"
              className="inline-flex h-8 items-center rounded-[var(--r-md)] border border-[var(--line)] px-3 text-[13px] font-medium text-[var(--ink-1)] hover:bg-[var(--surface-2)]"
            >
              Go home
            </Link>
          </div>
        }
      />
      {process.env.NODE_ENV === 'development' && error.message && (
        <pre className="mt-4 overflow-auto rounded-[var(--r-md)] bg-[var(--surface-2)] p-4 text-[12px] text-[var(--ink-2)]">
          {error.message}
        </pre>
      )}
    </PageShell>
  );
}

export function V2NotFound() {
  const user = useShellUser();
  return (
    <PageShell user={user} title="Not found">
      <EmptyState
        icon={Compass}
        title="We couldn't find that"
        description="It may have been deleted, or the link may be wrong."
        action={
          <Link
            href="/v2/home"
            className="inline-flex h-8 items-center rounded-[var(--r-md)] bg-[var(--accent)] px-3 text-[13px] font-medium text-[var(--on-accent)] hover:opacity-90"
          >
            Go home
          </Link>
        }
      />
    </PageShell>
  );
}
