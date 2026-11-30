'use client';

/**
 * Export page — /v2/recordings/[id]/export
 *
 * Presents all available export formats for a recording.
 *
 * TODO (Slice 4): Fetch format availability
 *   GET /api/recordings/[id]/export/formats
 *   Returns: Array<{ id: ExportFormatId, available: boolean }>
 *
 * See redesign/plan/slice4-share-report.md for full model spec.
 */

import { use } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { QueryErrorNotice } from '@/components/v2/query-error-notice';
import { isNotFoundError } from '@/lib/api-client';
import { useV2UserContext } from '@/components/v2/UserContext';
import { useRecording } from '@/hooks/use-recordings';
import { ExportPanel } from '@/components/v2/share';

// ── types ──────────────────────────────────────────────────────────────────────

interface PageParams {
  id: string;
}

// ── page component ─────────────────────────────────────────────────────────────

export default function ExportPage({
  params,
}: {
  params: Promise<PageParams>;
}) {
  const { id } = use(params);
  const user = useV2UserContext();
  const { data: recording, isLoading: recLoading, error: recError, refetch } = useRecording(id);

  if (!user.isLoaded || recLoading) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Export"
        title="Loading…"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  // A failed load is not "not found": say so, and offer a retry.
  if (recError && !isNotFoundError(recError)) {
    return (
      <PageShell
        user={{
          name: user.name,
          email: user.email,
          avatarUrl: user.imageUrl,
          onSettings: () => {},
        }}
        eyebrow="Export"
        title="Couldn't load this recording"
      >
        <QueryErrorNotice message={(recError as Error).message} onRetry={() => refetch()} />
      </PageShell>
    );
  }

  if (!recording) {
    return (
      <PageShell
        user={{
          name: user.name,
          email: user.email,
          avatarUrl: user.imageUrl,
          onSettings: () => {},
        }}
        eyebrow="Export"
        title="Recording not found"
      >
        <p className="text-sm text-[var(--ink-3)]">
          This recording does not exist or you do not have access to it.
        </p>
      </PageShell>
    );
  }

  const recTitle = recording.title ?? 'Untitled recording';

  return (
    <PageShell
      user={{
        name: user.name,
        email: user.email,
        avatarUrl: user.imageUrl,
        onSettings: () => {},
      }}
      eyebrow="Export"
      title={recTitle}
      breadcrumb={
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-[12px] text-[var(--ink-3)]"
        >
          <Link
            href="/v2/library"
            className="hover:text-[var(--ink-1)] transition-colors"
          >
            Library
          </Link>
          <ChevronLeft className="h-3 w-3 rotate-180" />
          <Link
            href={`/v2/recordings/${id}`}
            className="hover:text-[var(--ink-1)] transition-colors"
          >
            {recTitle}
          </Link>
          <ChevronLeft className="h-3 w-3 rotate-180" />
          <span className="text-[var(--ink-1)]">Export</span>
        </nav>
      }
    >
      <div className="pb-24">
        {/* Share link shortcut */}
        <p className="mb-5 text-[13px] text-[var(--ink-2)]">
          Share this recording with your team instead?{' '}
          <Link
            href={`/v2/recordings/${id}/share`}
            className="text-[var(--accent)] hover:underline"
          >
            Share settings →
          </Link>
        </p>

        <ExportPanel recordingId={id} />
      </div>
    </PageShell>
  );
}
