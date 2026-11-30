'use client';

/**
 * V2 Thread detail page.
 *
 * Route: /v2/threads/[id]
 * Design target: redesign/mockups/v2-threads.html (two-panel detail view)
 *
 * Layout:
 *  Desktop (lg+): two-column — [message feed flex-1] [recording context panel 288px]
 *  Mobile (<lg):  single column, recording context collapses to inline chip in header
 *
 * Data sources (real):
 *  - Thread + messages  → GET /api/threads/[id]
 *  - Archive/reopen     → PATCH /api/threads/[id] { status }
 *  - Send message       → POST /api/threads/[id]/messages
 *  - Recording context  → GET /api/recordings/[id] (right panel)
 */

import { use } from 'react';
import { PageShell } from '@/components/v2/page-shell';
import { ThreadDetail } from '@/components/v2/threads/ThreadDetail';
import { useAuth } from '@/hooks/use-auth';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
interface PageProps {
  params: Promise<{ id: string }>;
}

export default function V2ThreadDetailPage({ params }: PageProps) {
  // Un-gated 2026-09-06: the V2_PREVIEW_FEATURES ComingSoon here dated from
  // before the Thread backend shipped (2026-08-18). Real routes + UI since.
  const { id } = use(params);
  const { isLoading: authLoading, user } = useAuth();

  if (authLoading) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Discussions"
        title="Thread"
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
      title="Thread"
    >
      {/* ThreadDetail handles its own two-panel layout */}
      <div className="flex min-h-[calc(100vh-10rem)] flex-col pb-6">
        <ThreadDetail threadId={id} />
      </div>
    </PageShell>
  );
}
