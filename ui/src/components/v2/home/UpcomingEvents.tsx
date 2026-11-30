'use client';

import Link from 'next/link';
import { Calendar } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/v2/card';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { EmptyState } from '@/components/v2/empty-state';
import { cn } from '@/lib/utils';

export interface UpcomingEvent {
  id: string;
  title: string;
  /** E.g. "10:00" */
  time: string;
  /** E.g. "now" | "in 18m" | "pm" */
  timeSub?: string;
  platform?: string;
  attendeeCount?: number;
  /** 'live' | 'upcoming' | 'later' */
  status: 'live' | 'upcoming' | 'later';
  template?: string;
  /** href for "Send Spreix" or recording detail */
  recordingId?: string;
  scheduledMeetingId?: string;
}

interface MeetingRowProps {
  event: UpcomingEvent;
}

function MeetingRow({ event }: MeetingRowProps) {
  const isLive = event.status === 'live';
  return (
    <div
      className={cn(
        'flex items-center gap-3 border-b border-[var(--line-2)] px-4 py-3 transition-colors last:border-b-0',
        isLive
          ? 'bg-[var(--accent-soft)]'
          : 'hover:bg-[var(--surface-2)]',
      )}
    >
      {/* Time */}
      <div className="w-[52px] shrink-0 text-right">
        <p className="font-v2-mono text-[12px] font-semibold text-[var(--ink-1)]">
          {event.time}
        </p>
        {event.timeSub && (
          <p className="text-[10px] text-[var(--ink-3)]">{event.timeSub}</p>
        )}
      </div>

      {/* Info */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-medium text-[var(--ink-1)]">
          {event.title}
        </p>
        <p className="mt-0.5 truncate text-[11.5px] text-[var(--ink-3)]">
          {isLive ? (
            <Badge variant="live" className="h-4 text-[10px]">
              <span className="h-1 w-1 animate-v2-pulse rounded-full bg-[var(--accent)]" />
              Listening
            </Badge>
          ) : (
            <>
              {event.platform && <span>{event.platform}</span>}
              {event.attendeeCount !== undefined && (
                <span className="ml-1">· {event.attendeeCount} attendees</span>
              )}
            </>
          )}
        </p>
      </div>

      {/* Template badge */}
      {event.template && !isLive && (
        <Badge variant="info" className="hidden shrink-0 sm:inline-flex">
          {event.template}
        </Badge>
      )}

      {/* Action */}
      <div className="shrink-0">
        {isLive ? (
          event.recordingId ? (
            <Button variant="secondary" size="sm" asChild>
              <Link href={`/v2/recordings/${event.recordingId}`}>
                Open →
              </Link>
            </Button>
          ) : (
            <Button variant="ghost" size="sm" disabled>
              Live
            </Button>
          )
        ) : event.status === 'upcoming' ? (
          <Button variant="accent" size="sm" asChild>
            <Link
              href="/v2/calendar"
            >
              Send Spreix
            </Link>
          </Button>
        ) : (
          <Button variant="ghost" size="sm">
            Skip
          </Button>
        )}
      </div>
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="flex items-center gap-3 border-b border-[var(--line-2)] px-4 py-3 last:border-b-0">
      <Skeleton className="h-8 w-[52px] rounded-[var(--r-sm)]" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-2.5 w-1/3" />
      </div>
      <Skeleton className="h-7 w-20 rounded-[var(--r-sm)]" />
    </div>
  );
}

interface UpcomingEventsProps {
  events: UpcomingEvent[];
  isLoading?: boolean;
}

export function UpcomingEvents({ events, isLoading = false }: UpcomingEventsProps) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-row items-center justify-between p-4 pb-3">
        <CardTitle className="font-v2-serif text-[16px] font-medium">
          Today
        </CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/v2/calendar">Schedule all</Link>
        </Button>
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <div>
            {Array.from({ length: 3 }).map((_, i) => (
              <RowSkeleton key={i} />
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="px-4 pb-4">
            <EmptyState
              icon={Calendar}
              title="No meetings today"
              description="Connect your calendar to see upcoming meetings."
              action={
                <Button variant="secondary" size="sm" asChild>
                  <Link href="/v2/settings">
                    Connect calendar
                  </Link>
                </Button>
              }
            />
          </div>
        ) : (
          <div>
            {events.map((event) => (
              <MeetingRow key={event.id} event={event} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
