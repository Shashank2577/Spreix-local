'use client';

import { spreixOpen } from '@/native/web-links';
import { useRouter } from 'next/navigation';
import { memo } from 'react';
import { ExternalLink, Video, Users, Clock } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/v2/sheet';
import { Button } from '@/components/ui/v2/button';
import type { CalendarEvent, MeetingStatus } from './types';

/* ── helpers ──────────────────────────────────────────────────────────────── */

function statusLabel(status: MeetingStatus): string {
  switch (status) {
    case 'live':      return 'Live now';
    case 'completed': return 'Completed';
    case 'cancelled': return 'Cancelled';
    default:          return 'Scheduled';
  }
}

function statusBadgeClasses(status: MeetingStatus): string {
  switch (status) {
    case 'live':
      return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
    case 'completed':
      return 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300';
    case 'cancelled':
      return 'bg-[var(--surface-2)] text-[var(--ink-3)]';
    default:
      return 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300';
  }
}

function formatTimeRange(startAt: string, endAt: string): string {
  const start = new Date(startAt);
  const end = new Date(endAt);
  const dateStr = start.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const timeStr = `${start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – ${end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return `${dateStr} · ${timeStr}`;
}

/* ── Avatar stack ─────────────────────────────────────────────────────────── */

function AvatarStack({ attendees }: { attendees: CalendarEvent['attendees'] }) {
  const visible = attendees.slice(0, 5);
  const overflow = attendees.length - visible.length;

  return (
    <div className="flex items-center gap-2">
      <div className="flex -space-x-2">
        {visible.map((a) => (
          <div
            key={a.id}
            title={a.name}
            className={[
              'w-7 h-7 rounded-full border-2 border-[var(--surface-0)]',
              'bg-[var(--accent)] text-[var(--on-accent)] text-[11px] font-semibold',
              'flex items-center justify-center flex-shrink-0 select-none',
            ].join(' ')}
          >
            {a.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={a.avatarUrl}
                alt={a.name}
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              a.name[0]?.toUpperCase() ?? '?'
            )}
          </div>
        ))}
        {overflow > 0 && (
          <div
            className={[
              'w-7 h-7 rounded-full border-2 border-[var(--surface-0)]',
              'bg-[var(--surface-2)] text-[var(--ink-2)] text-[11px] font-semibold',
              'flex items-center justify-center flex-shrink-0',
            ].join(' ')}
          >
            +{overflow}
          </div>
        )}
      </div>
      <span className="text-[12px] text-[var(--ink-3)]">
        {attendees.length} attendee{attendees.length !== 1 ? 's' : ''}
      </span>
    </div>
  );
}

/* ── Component ────────────────────────────────────────────────────────────── */

interface EventDetailSheetProps {
  event: CalendarEvent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const EventDetailSheet = memo(function EventDetailSheet({
  event,
  open,
  onOpenChange,
}: EventDetailSheetProps) {
  const router = useRouter();
  if (!event) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full max-w-md flex flex-col gap-0 p-0">
        <SheetHeader className="px-5 pt-5 pb-4 border-b border-[var(--line)]">
          <div className="flex items-start justify-between gap-3">
            <SheetTitle className="text-[16px] font-semibold leading-snug text-[var(--ink-1)] pr-4">
              {event.title}
            </SheetTitle>
            <span
              className={[
                'flex-shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full',
                statusBadgeClasses(event.status),
              ].join(' ')}
            >
              {event.status === 'live' && (
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse mr-1" />
              )}
              {statusLabel(event.status)}
            </span>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">
          {/* Time */}
          <div className="flex items-center gap-2 text-[13px] text-[var(--ink-2)]">
            <Clock className="h-4 w-4 text-[var(--ink-3)] flex-shrink-0" />
            {formatTimeRange(event.startAt, event.endAt)}
          </div>

          {/* Attendees */}
          {event.attendees.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                Attendees
              </p>
              <AvatarStack attendees={event.attendees} />
            </div>
          )}

          {/* Meeting link */}
          {event.meetingUrl && (
            <div className="flex flex-col gap-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                Meeting link
              </p>
              <a
                href={event.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-[13px] text-[var(--accent)] hover:underline truncate"
              >
                <ExternalLink className="h-3.5 w-3.5 flex-shrink-0" />
                <span className="truncate">{event.meetingUrl}</span>
              </a>
            </div>
          )}

          {/* Recording chip */}
          {event.recordingId && (
            <div className="flex flex-col gap-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                Recording
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--r-md)] bg-[var(--surface-2)] text-[13px] font-medium text-[var(--ink-2)]">
                <Video className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                Recording available
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-4 border-t border-[var(--line)] flex gap-2">
          {event.status === 'live' && event.meetingUrl && (
            <Button
              variant="accent"
              size="sm"
              className="flex-1 gap-1.5"
              onClick={() => spreixOpen(event.meetingUrl)}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Join
            </Button>
          )}
          {event.recordingId && (
            <Button
              variant="outline"
              size="sm"
              className="flex-1 gap-1.5"
              onClick={() => {
                onOpenChange(false);
                router.push(`/v2/recordings/${event.recordingId}`);
              }}
            >
              <Video className="h-3.5 w-3.5" />
              View recording
            </Button>
          )}
          {!event.recordingId && event.status !== 'live' && (
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
});
