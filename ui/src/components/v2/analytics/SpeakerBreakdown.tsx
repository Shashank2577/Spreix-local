'use client';

import { Skeleton } from '@/components/ui/v2/skeleton';
import type { SpeakerStats } from './types';

interface SpeakerBreakdownProps {
  speakers: SpeakerStats[];
  isLoading: boolean;
}

function EmptyState() {
  return (
    <p className="py-6 text-center text-[13px] text-[var(--ink-3)]">
      No meeting data for this period
    </p>
  );
}

function SpeakerRow({ speaker }: { speaker: SpeakerStats }) {
  const hours = (speaker.totalMinutes / 60).toFixed(1);
  return (
    <div className="flex items-center gap-3 border-b border-[var(--line)] py-2 last:border-0">
      {/* Avatar */}
      <div
        className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-full text-[10px] font-bold text-white"
        style={{ background: speaker.avatarColor }}
      >
        {speaker.initials}
      </div>

      {/* Name */}
      <span className="w-14 flex-shrink-0 text-[13px] font-medium text-[var(--ink-1)]">
        {speaker.name}
      </span>

      {/* Progress bar */}
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${speaker.talkPercent}%`,
            background: speaker.avatarColor,
          }}
        />
      </div>

      {/* Stats */}
      <span className="w-16 text-right text-[11px] tabular-nums text-[var(--ink-3)]">
        {speaker.talkPercent}% · {hours}h
      </span>
    </div>
  );
}

export function SpeakerBreakdown({ speakers, isLoading }: SpeakerBreakdownProps) {
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-9 w-full rounded-[var(--r-sm)]" />
        ))}
      </div>
    );
  }

  if (!speakers.length) return <EmptyState />;

  return (
    <div>
      {speakers.map((s) => (
        <SpeakerRow key={s.id} speaker={s} />
      ))}
    </div>
  );
}
