'use client';

import { spreixOpen } from '@/native/web-links';
import { useMemo } from 'react';
import { ExternalLink, Video } from 'lucide-react';
import type { CalendarEvent, MeetingStatus } from './types';

/* ── helpers ──────────────────────────────────────────────────────────────── */

const DAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Returns the 7 days of the week containing `anchor` (Sun → Sat). */
function getWeekDays(anchor: Date): Date[] {
  const sunday = new Date(anchor);
  sunday.setDate(anchor.getDate() - anchor.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    return d;
  });
}

function pillClasses(status: MeetingStatus): string {
  switch (status) {
    case 'live':      return 'bg-red-500 text-white';
    case 'completed': return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200';
    case 'cancelled': return 'bg-[var(--surface-2)] text-[var(--ink-3)]';
    default:          return 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-200';
  }
}

function pillLabel(status: MeetingStatus, autoRecord?: boolean): string {
  if (status === 'live') return '● Live now';
  if (autoRecord) return 'Auto-record';
  switch (status) {
    case 'completed': return 'Completed';
    case 'cancelled': return 'Cancelled';
    default:          return 'Scheduled';
  }
}

/* ── sub-components ───────────────────────────────────────────────────────── */

interface WeekStripProps {
  selectedDate: Date;
  onSelectDate: (d: Date) => void;
}

function WeekStrip({ selectedDate, onSelectDate }: WeekStripProps) {
  const today = new Date();
  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);

  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
      {weekDays.map((day) => {
        const isToday = isSameDay(day, today);
        const isSelected = isSameDay(day, selectedDate);

        return (
          <button
            key={day.toISOString()}
            onClick={() => onSelectDate(day)}
            className="flex flex-col items-center gap-1 min-w-[40px] cursor-pointer focus-visible:outline-none"
          >
            <span
              className={[
                'text-[11px] font-medium uppercase',
                isToday ? 'text-[var(--accent)]' : 'text-[var(--ink-3)]',
              ].join(' ')}
            >
              {DAY_ABBR[day.getDay()]}
            </span>
            <span
              className={[
                'w-[34px] h-[34px] rounded-full flex items-center justify-center',
                'text-[15px] font-semibold transition-colors',
                isSelected && isToday
                  ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                  : isSelected
                  ? 'bg-[var(--surface-2)] text-[var(--ink-1)]'
                  : 'text-[var(--ink-2)]',
              ].join(' ')}
            >
              {day.getDate()}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface MeetingRowProps {
  event: CalendarEvent;
  onClick: () => void;
}

function MeetingRow({ event, onClick }: MeetingRowProps) {
  const start = new Date(event.startAt);
  const end = new Date(event.endAt);
  const diffMin = Math.round((end.getTime() - start.getTime()) / 60000);

  return (
    <div
      onClick={onClick}
      className={[
        'flex gap-0 rounded-[var(--r-lg)] border overflow-hidden',
        'bg-[var(--surface-1)] cursor-pointer',
        event.status === 'live'
          ? 'border-[var(--accent)] border-l-[3px]'
          : 'border-[var(--line)]',
      ].join(' ')}
    >
      {/* Time column */}
      <div
        className={[
          'w-[60px] flex-shrink-0 flex flex-col items-end px-2 py-3',
          'border-r border-[var(--line)] bg-[var(--surface-0)]',
        ].join(' ')}
      >
        <span className="text-[13px] font-semibold text-[var(--ink-1)]">
          {start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </span>
        <span className="text-[10px] text-[var(--ink-3)] mt-0.5">{diffMin} min</span>
      </div>

      {/* Body */}
      <div className="flex-1 px-3 py-2.5">
        <p className="text-[14px] font-medium text-[var(--ink-1)] mb-1">{event.title}</p>
        {event.attendees.length > 0 && (
          <p className="text-[12px] text-[var(--ink-3)] mb-2">
            {event.platform ?? 'Meeting'} · {event.attendees.length} attendee
            {event.attendees.length !== 1 ? 's' : ''}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <span
            className={[
              'text-[11px] font-semibold px-2 py-0.5 rounded-full',
              pillClasses(event.status),
            ].join(' ')}
          >
            {pillLabel(event.status, event.autoRecord)}
          </span>
          <div className="flex gap-1.5">
            {event.status === 'live' && event.meetingUrl && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  spreixOpen(event.meetingUrl);
                }}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-[var(--r-md)] border border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
              >
                Open
              </button>
            )}
            {event.recordingId && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  // TODO: navigate to /v2/library/[recordingId]
                }}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-0)] text-[var(--ink-2)]"
              >
                View
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Main component ───────────────────────────────────────────────────────── */

interface MobileCalendarProps {
  selectedDate: Date;
  events: CalendarEvent[];
  onSelectDate: (d: Date) => void;
  onSelectEvent: (event: CalendarEvent) => void;
}

export function MobileCalendar({
  selectedDate,
  events,
  onSelectDate,
  onSelectEvent,
}: MobileCalendarProps) {
  const dayEvents = useMemo(
    () =>
      events
        .filter((ev) => isSameDay(new Date(ev.startAt), selectedDate))
        .sort(
          (a, b) =>
            new Date(a.startAt).getTime() - new Date(b.startAt).getTime(),
        ),
    [events, selectedDate],
  );

  const dayLabel = selectedDate.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="flex flex-col gap-4">
      {/* Horizontal week strip */}
      <WeekStrip selectedDate={selectedDate} onSelectDate={onSelectDate} />

      {/* Day heading */}
      <h2 className="text-[20px] font-bold tracking-tight text-[var(--ink-1)] font-serif">
        {dayLabel}
      </h2>

      {/* Meeting list */}
      {dayEvents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <span className="text-3xl mb-3">📅</span>
          <p className="text-[14px] font-medium text-[var(--ink-2)]">No meetings today</p>
          <p className="text-[12px] text-[var(--ink-3)] mt-1">Enjoy the free time!</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {dayEvents.map((ev) => (
            <MeetingRow key={ev.id} event={ev} onClick={() => onSelectEvent(ev)} />
          ))}
        </div>
      )}
    </div>
  );
}
