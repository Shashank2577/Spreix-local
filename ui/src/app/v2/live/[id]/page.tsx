'use client';

/**
 * V2 Live Meeting page.
 *
 * Route: /v2/live/[id]
 *
 * Real-time (roadmap 23 · E4): while the bot records, it uploads ~60s audio
 * chunks → insightstream transcribes them incrementally → LiveTranscriptSegment
 * rows → this page streams them over SSE (GET /api/recordings/[id]/live) with a
 * poll fallback, and hands off to the recording page for the full analysis once
 * the meeting ends. Live rows are interim — the end-of-meeting pipeline stays
 * authoritative.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Radio } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { useV2UserContext } from '@/components/v2/UserContext';
import { LiveTranscriptFeed } from '@/components/v2/live/LiveTranscriptFeed';
import type { TranscriptSegment } from '@/components/v2/live/types';
import { useLiveTranscript } from '@/hooks/use-live-transcript';
import { liveStatusView } from '@/components/v2/live/status-view';
import { BotFailureNotice } from '@/components/v2/recording/BotFailureNotice';
import { EndReasonNotice } from '@/components/v2/recording/EndReasonNotice';
import { StopRecordingButton } from '@/components/v2/live/StopRecordingButton';
import { ImpersonationBannerFromAuth } from '@/components/v2/impersonation-banner';
import { SearchEntry } from '@/components/v2/search-entry';
import type { LiveSegmentDTO } from '@/lib/live-transcript';

interface LivePageProps {
  params: Promise<{ id: string }>;
}

interface RecordingMeta {
  id: string;
  status: string;
  title: string | null;
  startedAt: string | null;
  platform: string | null;
  errorMessage: string | null;
  endReason?: string | null;
  meetingUrl: string | null;
}

// ── display mapping ────────────────────────────────────────────────────────────

const AVATAR_COLORS = [
  '#DC2626', '#2563EB', '#059669', '#D97706',
  '#7C3AED', '#0891B2', '#DB2777', '#65A30D',
];

function stableColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function toFeedSegment(seg: LiveSegmentDTO): TranscriptSegment {
  const speaker = seg.speakerName || seg.speakerLabel || 'Unknown';
  const initials = speaker
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
  return {
    id: seg.id,
    timestamp: formatClock(seg.startTime),
    offsetSeconds: seg.startTime,
    speakerId: seg.speakerLabel ?? speaker,
    speakerName: speaker,
    speakerInitials: initials || '?',
    speakerColor: stableColor(seg.speakerLabel ?? speaker),
    text: seg.text,
  };
}

// ── page ───────────────────────────────────────────────────────────────────────

export default function LivePage({ params }: LivePageProps) {
  const { id } = use(params);
  const router = useRouter();
  useV2UserContext();

  const [meta, setMeta] = useState<RecordingMeta | null>(null);
  const [metaError, setMetaError] = useState(false);

  const liveStatus = meta?.status ?? null;
  const { segments, status, ended, transport, resume } = useLiveTranscript(id, {
    enabled: Boolean(id),
  });

  // The stream's status is fresher than the one-shot meta fetch — prefer it.
  const effectiveStatus = status ?? liveStatus;
  const view = liveStatusView(effectiveStatus, ended);
  const meetingOver = !view.inFlight;
  // A bot failure's reason, and how a meeting ended, are written with the status
  // change, so re-read the meta once the stream reports one (the first read
  // predates it).
  const metaKey = view.canRetry || meetingOver ? `${id}:${effectiveStatus}` : id;

  // Recording meta comes from the same endpoint's JSON snapshot (cheap — status,
  // title, start time, error). The stream itself is owned by the hook.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await spreixFetch(`/api/recordings/${id}/live?poll=1`, { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { recording: RecordingMeta };
        if (active) setMeta(data.recording);
      } catch {
        if (active) setMetaError(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, metaKey]);

  // Elapsed clock — ticks while the meeting is in flight, freezes when over.
  const startedAtMs = meta?.startedAt ? new Date(meta.startedAt).getTime() : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAtMs || meetingOver) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAtMs, meetingOver]);
  const elapsedSec = startedAtMs ? Math.max(0, Math.floor((now - startedAtMs) / 1000)) : 0;

  const feedSegments = useMemo(() => segments.map(toFeedSegment), [segments]);

  return (
    <div className="live-page flex min-h-dvh flex-col bg-[var(--surface-0)] text-[var(--ink-1)]">
      <ImpersonationBannerFromAuth />
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 border-b border-[var(--line)] bg-[var(--surface-0)] px-4 py-3 sticky top-0 z-50">
        <Button
          variant="ghost"
          size="sm"
          className="gap-1 px-2 text-[var(--ink-3)]"
          onClick={() => router.back()}
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden text-[12px] sm:inline">Back</span>
        </Button>

        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {view.tone === 'danger' ? (
            <span className="rounded-full border border-[var(--danger)] bg-[var(--danger-soft,#FEE2E2)] px-2.5 py-1 text-[11px] font-bold tracking-widest uppercase text-[var(--danger,#DC2626)]">
              {view.badge}
            </span>
          ) : meetingOver ? (
            <span className="rounded-full border border-[var(--line)] bg-[var(--surface-1)] px-2.5 py-1 text-[11px] font-bold tracking-widest uppercase text-[var(--ink-3)]">
              {view.badge}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--danger-soft,#FEE2E2)] px-2.5 py-1 text-[11px] font-bold tracking-widest uppercase text-[var(--danger,#DC2626)]">
              <span className="relative flex h-[7px] w-[7px]">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--danger,#DC2626)] opacity-60" />
                <span className="relative inline-flex h-[7px] w-[7px] rounded-full bg-[var(--danger,#DC2626)]" />
              </span>
              {view.badge}
            </span>
          )}
          <p className="truncate text-[13px] font-medium text-[var(--ink-2)]">
            {meta?.title || 'Live meeting'}
          </p>
        </div>

        {startedAtMs && (
          <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--ink-1)]">
            {formatClock(elapsedSec)}
          </span>
        )}

        {/* Search from the live page (spec 004, FR-033). The transcript stream is owned by this page, not by the entry. */}
        <SearchEntry variant="icon" />

        {/* Stop: only while a bot is in (or joining) the meeting. */}
        {(effectiveStatus === 'joining' || effectiveStatus === 'recording') && !metaError && (
          <StopRecordingButton recordingId={id} />
        )}
      </div>

      {/* ── Body ───────────────────────────────────────────────────────────── */}
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-4 py-5">
        {metaError ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="max-w-md text-center">
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface-1)]">
                <Radio className="h-6 w-6 text-[var(--ink-3)]" aria-hidden="true" />
              </div>
              <h1 className="font-v2-serif text-2xl font-bold text-[var(--ink-1)]">
                Couldn&apos;t load this meeting
              </h1>
              <p className="mt-3 text-[13px] leading-6 text-[var(--ink-3)]">
                The live view is unavailable. The recording page always shows the
                current status and results.
              </p>
              <div className="mt-7">
                <Button variant="accent" size="sm" asChild>
                  <a href={`/v2/recordings/${id}`}>
                    Open recording page
                    <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </a>
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Status line */}
            <div className="flex items-center justify-between text-[12px] text-[var(--ink-3)]">
              <span>{view.line}</span>
              {transport === 'poll' && (
                <span className="shrink-0 rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px] uppercase tracking-wider">
                  Polling
                </span>
              )}
              {transport === 'paused' && (
                <span className="flex shrink-0 items-center gap-2">
                  <span>No new lines for a while, so updates are paused.</span>
                  <Button variant="outline" size="sm" onClick={resume}>
                    Resume
                  </Button>
                </span>
              )}
            </div>

            {/* Feed */}
            <LiveTranscriptFeed
              segments={feedSegments}
              ended={meetingOver}
              className="min-h-[420px] flex-1"
            />

            {/* The bot never recorded: say why, and offer to send it again. */}
            <BotFailureNotice
              status={effectiveStatus}
              errorMessage={meta?.errorMessage}
              meetingUrl={meta?.meetingUrl}
              fallbackHref={`/v2/recordings/${id}`}
            />

            {/* How it ended (everyone left / removed / host ended it / time limit / you stopped). */}
            {meetingOver && <EndReasonNotice status={effectiveStatus} endReason={meta?.endReason} />}

            {/* Handoff once the meeting is over and an analysis exists */}
            {meetingOver && view.hasAnalysis && (
              <div className="flex items-center justify-between gap-3 rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] px-4 py-3">
                <p className="text-[13px] text-[var(--ink-2)]">
                  Full analysis, transcript, and highlights live on the recording
                  page.
                </p>
                <Button variant="accent" size="sm" asChild className="shrink-0">
                  <a href={`/v2/recordings/${id}`}>
                    Open analysis
                    <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </a>
                </Button>
              </div>
            )}
          </>
        )}
      </div>

    </div>
  );
}
