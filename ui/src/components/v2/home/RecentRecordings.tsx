'use client';

import Link from 'next/link';
import { Play, Clock, Users } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/v2/card';
import { Badge } from '@/components/ui/v2/badge';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { EmptyState } from '@/components/v2/empty-state';

export interface RecentRecording {
  id: string;
  title: string;
  date: string;
  /** Formatted duration string, e.g. "42:18" */
  duration?: string;
  participantCount?: number;
  /** Decisions extracted */
  decisionCount?: number;
  /** Actions extracted */
  actionCount?: number;
  status: 'completed' | 'processing' | 'recording' | 'failed' | string;
  hasAnalysis?: boolean;
}

interface RecentRecordingsProps {
  recordings: RecentRecording[];
  isLoading?: boolean;
}

function statusBadge(rec: RecentRecording) {
  if (rec.status === 'recording') {
    return (
      <Badge variant="live">
        <span className="h-1 w-1 animate-v2-pulse rounded-full bg-[var(--accent)]" />
        Live
      </Badge>
    );
  }
  if (rec.status === 'processing') return <Badge variant="warn">Processing</Badge>;
  if (rec.hasAnalysis) return <Badge variant="positive">AI ready</Badge>;
  return <Badge variant="default">Completed</Badge>;
}

function RecordingRow({ rec }: { rec: RecentRecording }) {
  return (
    <Link
      href={`/v2/recordings/${rec.id}`}
      className="group flex items-center gap-3 rounded-[var(--r-md)] px-3 py-2.5 transition-colors hover:bg-[var(--surface-2)]"
    >
      {/* Thumb */}
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--r-sm)] bg-[var(--surface-2)] text-[var(--ink-3)] group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent)]">
        <Play className="h-4 w-4" />
      </div>

      {/* Body */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-medium text-[var(--ink-1)]">{rec.title}</p>
        <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-[var(--ink-3)]">
          <span>{rec.date}</span>
          {rec.duration && (
            <>
              <span>·</span>
              <span className="flex items-center gap-0.5 font-v2-mono">
                <Clock className="h-3 w-3" />
                {rec.duration}
              </span>
            </>
          )}
          {rec.participantCount !== undefined && (
            <>
              <span>·</span>
              <span className="flex items-center gap-0.5">
                <Users className="h-3 w-3" />
                {rec.participantCount}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Badges */}
      <div className="flex shrink-0 items-center gap-1.5">
        {rec.decisionCount !== undefined && rec.decisionCount > 0 && (
          <Badge variant="positive">{rec.decisionCount} decisions</Badge>
        )}
        {rec.actionCount !== undefined && rec.actionCount > 0 && (
          <Badge variant="default">{rec.actionCount} actions</Badge>
        )}
        {statusBadge(rec)}
      </div>
    </Link>
  );
}

function RowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <Skeleton className="h-9 w-9 rounded-[var(--r-sm)]" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-2.5 w-1/3" />
      </div>
      <Skeleton className="h-5 w-16 rounded-full" />
    </div>
  );
}

export function RecentRecordings({
  recordings,
  isLoading = false,
}: RecentRecordingsProps) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between p-4 pb-2">
        <CardTitle className="font-v2-serif text-[16px] font-medium">
          Latest recap
        </CardTitle>
        <Link
          href="/v2/library"
          className="text-[12.5px] font-medium text-[var(--accent)] hover:underline"
        >
          Open meeting →
        </Link>
      </CardHeader>

      <CardContent className="p-1.5 pb-2">
        {isLoading ? (
          <div className="flex flex-col">
            {Array.from({ length: 4 }).map((_, i) => (
              <RowSkeleton key={i} />
            ))}
          </div>
        ) : recordings.length === 0 ? (
          <div className="px-2 pb-2">
            <EmptyState
              icon={Play}
              title="No recordings yet"
              description="Your recorded meetings will appear here."
            />
          </div>
        ) : (
          <div className="flex flex-col">
            {recordings.map((rec) => (
              <RecordingRow key={rec.id} rec={rec} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
