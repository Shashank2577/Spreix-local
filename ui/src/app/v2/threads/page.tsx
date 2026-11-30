'use client';

/**
 * V2 Threads list page.
 *
 * Route: /v2/threads
 * Design target: redesign/mockups/v2-threads.html + v2-mobile-threads.html
 *
 * Data sources (real):
 *  - Thread list → GET /api/threads
 *
 * Still not backed by the API (Thread model has no unread/mentions/
 * participants fields yet): unread/mentions/following filters. They render
 * but derive from what the endpoint returns today (message counts); see
 * ThreadList for details.
 */

import { Plus } from 'lucide-react';
import { PageShell } from '@/components/v2/page-shell';
import { Button } from '@/components/ui/v2/button';
import { ThreadList } from '@/components/v2/threads/ThreadList';
import { useAuth } from '@/hooks/use-auth';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
export default function V2ThreadsPage() {
  // Previously gated on V2_PREVIEW_FEATURES with a "backend models haven't
  // shipped" ComingSoon — stale since 2026-08-18: Thread/ThreadMessage models,
  // /api/threads routes, and this UI are all real. Home still uses the flag
  // to hide its mock placeholder previews; that usage stays.
  const { isLoading: authLoading, user } = useAuth();

  if (authLoading) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Discussions"
        title="Threads"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  return (
    <PageShell
      user={{
        name: user?.name ?? user?.email ?? '',
        email: user?.email ?? '',
        onSettings: () => {},
      }}
      eyebrow="Discussions"
      title="Threads"
      topbarActions={
        // TODO: open new-thread dialog — POST /api/threads
        <Button variant="accent" size="sm" className="shrink-0">
          <Plus className="h-3.5 w-3.5" />
          New thread
        </Button>
      }
    >
      <div className="mx-auto max-w-2xl pb-12 lg:max-w-none">
        <ThreadList />
      </div>
    </PageShell>
  );
}
