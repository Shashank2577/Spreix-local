'use client';

import { compactTalkTimeSegments, type TalkTimeSpeakerInput } from '@/lib/talk-time/format-talk-time';
import { speakerColor } from './SpeakerTimeline';

interface TalkTimeBarProps {
  speakers: TalkTimeSpeakerInput[];
  totalSeconds: number;
}

/**
 * TalkTimeBar — compact per-speaker talk-time bar, sourced from
 * GET /api/recordings/[id]/talk-time (ground-truth, computed from
 * TranscriptSegment durations — not the analysis pipeline's own speaker
 * estimate). Not gated by any org flag: the underlying data always exists.
 */
export function TalkTimeBar({ speakers, totalSeconds }: TalkTimeBarProps) {
  if (!speakers || speakers.length === 0 || totalSeconds <= 0) return null;
  const segments = compactTalkTimeSegments(speakers);

  return (
    <div
      className="rounded-[var(--r-md)] p-3 space-y-2"
      style={{ background: 'var(--surface-1)', border: '1px solid var(--line)' }}
    >
      <p
        className="text-[11px] font-medium uppercase tracking-wide"
        style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-sans)' }}
      >
        Talk time
      </p>
      <div
        className="w-full flex gap-0.5 overflow-hidden"
        style={{ height: 10, borderRadius: 'var(--r-sm)' }}
      >
        {segments.map((seg, i) => (
          <div
            key={seg.key}
            title={`${seg.label} · ${seg.durationLabel} · ${seg.percent}%`}
            style={{
              width: `${seg.percent}%`,
              background: speakerColor(i),
              opacity: 0.85,
              minWidth: seg.percent > 0 ? 4 : 0,
              flexShrink: 0,
            }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {segments.map((seg, i) => (
          <span
            key={seg.key}
            className="inline-flex items-center gap-1.5 text-[11px]"
            style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-mono)' }}
          >
            <span
              className="inline-block rounded-full"
              style={{ width: 6, height: 6, background: speakerColor(i) }}
            />
            {seg.label} · {seg.percent}%
          </span>
        ))}
      </div>
    </div>
  );
}
