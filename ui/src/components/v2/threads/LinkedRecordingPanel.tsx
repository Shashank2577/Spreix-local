'use client';

import { Calendar, Clock, Users, ChevronRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { cn } from '@/lib/utils';

export interface RecordingContext {
  id: string;
  title: string;
  date: string;
  duration: string;
  participantCount: number;
  keyInsights: string[];
}

// TODO: replace with useQuery(['recording', recordingId], () => fetchRecording(recordingId))
// when real recordings are linked (GET /api/recordings/[id])
function useRecordingContext(
  _recordingId: string,
): { data: RecordingContext | null; isLoading: boolean } {
  return {
    data: null,
    isLoading: false,
  };
}

interface LinkedRecordingPanelProps {
  recordingId: string;
  className?: string;
}

export function LinkedRecordingPanel({ recordingId, className }: LinkedRecordingPanelProps) {
  const { data: recording, isLoading } = useRecordingContext(recordingId);

  if (isLoading) {
    return <LinkedRecordingPanelSkeleton className={className} />;
  }

  if (!recording) {
    return (
      <div
        className={cn(
          'rounded-[var(--r-lg)] border border-dashed border-[var(--line)] bg-[var(--surface-1)] p-4 text-center text-[13px] text-[var(--ink-3)]',
          className,
        )}
      >
        No recording linked to this thread.
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)]',
        className,
      )}
    >
      {/* Panel header */}
      <div className="border-b border-[var(--line)] px-4 py-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">
          Linked recording
        </p>
      </div>

      {/* Recording metadata */}
      <div className="px-4 py-3">
        <div className="mb-3 flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold leading-snug text-[var(--ink-1)]">
            {recording.title}
          </h3>
          {/* TODO: link to /v2/recording/[id] when real recording IDs are wired */}
          <button
            type="button"
            title="Open recording"
            className="shrink-0 text-[var(--ink-3)] hover:text-[var(--ink-1)]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-3 text-[11px] text-[var(--ink-3)]">
          <span className="flex items-center gap-1">
            <Calendar className="h-3 w-3" aria-hidden="true" />
            {recording.date}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {recording.duration}
          </span>
          <span className="flex items-center gap-1">
            <Users className="h-3 w-3" aria-hidden="true" />
            {recording.participantCount} participants
          </span>
        </div>
      </div>

      {/* Key insights */}
      {recording.keyInsights.length > 0 && (
        <div className="border-t border-[var(--line)] px-4 py-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[var(--ink-3)]">
            Key insights
          </p>
          <ul className="flex flex-col gap-1.5" role="list">
            {recording.keyInsights.map((insight, i) => (
              <li
                key={i}
                className="flex items-start gap-2 text-[12px] leading-[1.5] text-[var(--ink-2)]"
              >
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                  aria-hidden="true"
                />
                {insight}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* CTA */}
      <div className="border-t border-[var(--line)] px-4 py-3">
        {/* TODO: link to actual recording detail page */}
        <button
          type="button"
          className="text-[12px] font-medium text-[var(--accent)] hover:underline"
        >
          Open full recording →
        </button>
      </div>
    </div>
  );
}

function LinkedRecordingPanelSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)]', className)}
    >
      <div className="border-b border-[var(--line)] px-4 py-3">
        <Skeleton className="h-2.5 w-28" />
      </div>
      <div className="space-y-3 px-4 py-3">
        <Skeleton className="h-4 w-4/5" />
        <div className="flex gap-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <div className="space-y-2 border-t border-[var(--line)] px-4 py-3">
        <Skeleton className="h-2.5 w-20" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
    </div>
  );
}
