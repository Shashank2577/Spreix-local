'use client';

/**
 * LiveTranscriptFeed — scrollable, auto-scrolling live transcript.
 *
 * Presentational: segments arrive via props from useLiveTranscript (roadmap
 * 23 · E4), which owns the SSE transport and its poll fallback. New segments
 * animate in with a CSS fade-up; the feed auto-scrolls to the newest line
 * while the meeting is in flight.
 */

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type { TranscriptSegment } from './types';

// ── component ─────────────────────────────────────────────────────────────────

interface LiveTranscriptFeedProps {
  /** Display-mapped segments (timestamp/speakerName/initials/color resolved). */
  segments: TranscriptSegment[];
  /** True once the recording reached a terminal status — hides the pending row. */
  ended?: boolean;
  className?: string;
}

export function LiveTranscriptFeed({
  segments,
  ended = false,
  className,
}: LiveTranscriptFeedProps) {
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const prevIdsRef = useRef<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  // Track which segments are fresh (for the fade-up animation)
  useEffect(() => {
    const prevIds = prevIdsRef.current;
    const fresh = segments.filter((s) => !prevIds.has(s.id)).map((s) => s.id);
    prevIdsRef.current = new Set(segments.map((s) => s.id));
    if (fresh.length > 0) {
      setNewIds(new Set(fresh));
    }
  }, [segments]);

  // Auto-scroll to bottom when new segments arrive
  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [segments]);

  // Clear "new" status after animation completes
  useEffect(() => {
    if (!newIds.size) return;
    const timer = setTimeout(() => setNewIds(new Set()), 600);
    return () => clearTimeout(timer);
  }, [newIds]);

  return (
    <div
      className={cn(
        'flex flex-col rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] overflow-hidden',
        className,
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--line)]">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-3)]">
          Live transcript
        </span>
        {ended ? (
          <span className="text-[10px] font-bold tracking-widest uppercase text-[var(--ink-3)]">
            Recording ended
          </span>
        ) : (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5',
              'bg-[var(--danger-soft,#FEE2E2)] text-[var(--danger,#DC2626)]',
              'text-[10px] font-bold tracking-widest uppercase',
            )}
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--danger,#DC2626)] opacity-60" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[var(--danger,#DC2626)]" />
            </span>
            LIVE
          </span>
        )}
      </div>

      {/* Scrollable body */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto min-h-0">
        {segments.length === 0 ? (
          <div className="flex items-center justify-center h-full py-12">
            <p className="text-[13px] italic text-[var(--ink-3)]">
              {ended
                ? 'No live transcript was captured for this meeting.'
                : 'Waiting for transcription…'}
            </p>
          </div>
        ) : (
          <>
            {segments.map((seg) => (
              <TranscriptLine
                key={seg.id}
                segment={seg}
                isNew={newIds.has(seg.id)}
              />
            ))}

            {/* "Transcribing…" pending indicator — only while the meeting runs */}
            {!ended && (
              <div className="grid grid-cols-[44px_1fr] px-3 py-2 border-b border-[var(--line-2,var(--line))]">
                <span className="font-mono text-[11px] text-[var(--ink-3)] pt-0.5 animate-[blink_1.4s_ease-in-out_infinite]">
                  …
                </span>
                <span className="text-[12px] italic text-[var(--ink-3)] animate-[blink_1.4s_ease-in-out_infinite]">
                  Transcribing
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── sub-component ─────────────────────────────────────────────────────────────

interface TranscriptLineProps {
  segment: TranscriptSegment;
  isNew: boolean;
}

function TranscriptLine({ segment, isNew }: TranscriptLineProps) {
  return (
    <div
      className={cn(
        'grid grid-cols-[44px_1fr] px-3 py-2 border-b border-[var(--line-2,var(--line))]',
        isNew && 'animate-[fadeUp_300ms_var(--ease-out,ease-out)]',
      )}
    >
      {/* Timestamp */}
      <span className="font-mono text-[11px] text-[var(--ink-3)] pt-0.5 leading-none">
        {segment.timestamp}
      </span>

      {/* Speaker + text */}
      <div>
        <div className="flex items-center gap-1.5 mb-0.5">
          {/* Mini avatar */}
          <span
            className="inline-flex items-center justify-center rounded-full text-[9px] font-bold text-white w-4 h-4 flex-shrink-0"
            style={{ backgroundColor: segment.speakerColor }}
          >
            {segment.speakerInitials}
          </span>
          <span className="text-[11px] font-semibold text-[var(--ink-2)]">
            {segment.speakerName}
          </span>
        </div>
        <p className="text-[13px] leading-5 text-[var(--ink-1)]">
          {segment.text}
        </p>
      </div>
    </div>
  );
}
