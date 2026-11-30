'use client';

/**
 * Share page — /v2/recordings/[id]/share
 *
 * Allows the recording owner to:
 *   - Generate / manage a public share link
 *   - Invite specific people with per-person permission levels
 *   - Preview what the shared view looks like to recipients
 *
 * The link card talks to /api/recordings/[id]/share itself. The permissions
 * panel below it is still a mock (see its own TODO).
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
import {
  ShareLinkCard,
  SharePermissionsPanel,
  SharePreview,
} from '@/components/v2/share';

// ── types ──────────────────────────────────────────────────────────────────────

interface PageParams {
  id: string;
}

// ── page component ─────────────────────────────────────────────────────────────

export default function SharePage({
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
        eyebrow="Share"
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
        eyebrow="Share"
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
        eyebrow="Share"
        title="Recording not found"
      >
        <p className="text-sm text-[var(--ink-3)]">
          This recording does not exist or you do not have access to it.
        </p>
      </PageShell>
    );
  }

  const recTitle = recording.title ?? 'Untitled recording';
  const durationMin = recording.durationSeconds
    ? Math.round(recording.durationSeconds / 60)
    : undefined;
  const recordingDate = recording.startedAt
    ? new Date(recording.startedAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : undefined;
  const attendeeCount = recording.participantCount ?? undefined;

  return (
    <PageShell
      user={{
        name: user.name,
        email: user.email,
        avatarUrl: user.imageUrl,
        onSettings: () => {},
      }}
      eyebrow="Share"
      title={recTitle}
      breadcrumb={
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12px] text-[var(--ink-3)]">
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
          <span className="text-[var(--ink-1)]">Share</span>
        </nav>
      }
    >
      <div className="pb-24">
        {/* Export link shortcut */}
        <p className="mb-5 text-[13px] text-[var(--ink-2)]">
          Control who can access this recording.{' '}
          <Link
            href={`/v2/recordings/${id}/export`}
            className="text-[var(--accent)] hover:underline"
          >
            Export instead →
          </Link>
        </p>

        {/*
         * Layout:
         *   - Desktop (lg): 3-column grid: [link+perms col] + [preview col]
         *   - Mobile: single column, stacked
         */}
        <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
          {/* Left column — link + permissions */}
          <div className="flex flex-col gap-5">
            <ShareLinkCard recordingId={id} />
            <SharePermissionsPanel recordingId={id} />
          </div>

          {/* Right column — preview */}
          <div>
            <SharePreview
              recordingTitle={recTitle}
              recordingDate={recordingDate}
              durationMin={durationMin}
              attendeeCount={attendeeCount}
            />
          </div>
        </div>
      </div>
    </PageShell>
  );
}
