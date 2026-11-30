'use client';

import { useMemo } from 'react';
import type { CalendarEvent, MeetingStatus } from './types';

const HOURS = Array.from({ length: 24 }, (_, i) => i);

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function getWeekDays(anchor: Date): Date[] {
  const sunday = new Date(anchor);
  sunday.setDate(anchor.getDate() - anchor.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    return d;
  });
}

function formatHour(h: number): string {
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

function eventTop(startAt: string): number {
  const d = new Date(startAt);
  return (d.getHours() + d.getMinutes() / 60) * 56; // 56px per hour
}

function eventHeight(startAt: string, endAt: string): number {
  const s = new Date(startAt);
  const e = new Date(endAt);
  const diffMin = (e.getTime() - s.getTime()) / 60000;
  return Math.max((diffMin / 60) * 56, 24); // min 24px
}

function statusBg(status: MeetingStatus): string {
  switch (status) {
    case 'live':      return 'bg-red-500 text-white';
    case 'completed': return 'bg-green-100 text-green-900 dark:bg-green-900/40 dark:text-green-200';
    case 'cancelled': return 'bg-[var(--surface-2)] text-[var(--ink-3)] line-through';
    default:          return 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-200';
  }
}

const DAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TOTAL_HEIGHT = 24 * 56; // 1344px

interface WeekViewProps {
  anchorDate: Date;
  events: CalendarEvent[];
  onSelectEvent: (event: CalendarEvent) => void;
}

export function WeekView({ anchorDate, events, onSelectEvent }: WeekViewProps) {
  const today = new Date();
  const weekDays = useMemo(() => getWeekDays(anchorDate), [anchorDate]);

  return (
    <div className="flex flex-col overflow-hidden border border-[var(--line)] rounded-[var(--r-lg)]">
      {/* Day headers */}
      <div className="grid grid-cols-[56px_repeat(7,1fr)] border-b border-[var(--line)] bg-[var(--surface-1)]">
        <div /> {/* gutter */}
        {weekDays.map((day) => {
          const isToday = isSameDay(day, today);
          return (
            <div
              key={day.toISOString()}
              className="flex flex-col items-center py-2 border-l border-[var(--line)]"
            >
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-3)]">
                {DAY_ABBR[day.getDay()]}
              </span>
              <span
                className={[
                  'mt-1 w-7 h-7 flex items-center justify-center rounded-full',
                  'text-[13px] font-semibold',
                  isToday ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--ink-2)]',
                ].join(' ')}
              >
                {day.getDate()}
              </span>
            </div>
          );
        })}
      </div>

      {/* Time grid */}
      <div className="overflow-y-auto" style={{ maxHeight: 560 }}>
        <div
          className="grid grid-cols-[56px_repeat(7,1fr)] relative"
          style={{ height: TOTAL_HEIGHT }}
        >
          {/* Hour labels */}
          <div className="relative">
            {HOURS.map((h) => (
              <div
                key={h}
                className="absolute left-0 right-0 flex items-start justify-end pr-2"
                style={{ top: h * 56 }}
              >
                <span className="text-[10px] text-[var(--ink-3)] -translate-y-2 select-none">
                  {formatHour(h)}
                </span>
              </div>
            ))}
          </div>

          {/* Day columns */}
          {weekDays.map((day, colIdx) => {
            const dayEvents = events.filter((ev) =>
              isSameDay(new Date(ev.startAt), day),
            );

            return (
              <div
                key={day.toISOString()}
                className="relative border-l border-[var(--line)]"
                style={{ height: TOTAL_HEIGHT }}
              >
                {/* Hour lines */}
                {HOURS.map((h) => (
                  <div
                    key={h}
                    className="absolute left-0 right-0 border-t border-[var(--line)]/60"
                    style={{ top: h * 56 }}
                  />
                ))}

                {/* Events */}
                {dayEvents.map((ev) => (
                  <button
                    key={ev.id}
                    onClick={() => onSelectEvent(ev)}
                    title={ev.title}
                    className={[
                      'absolute left-1 right-1 rounded px-1.5 py-0.5 text-left',
                      'text-[11px] font-medium overflow-hidden cursor-pointer',
                      'hover:opacity-80 transition-opacity',
                      'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]',
                      statusBg(ev.status),
                    ].join(' ')}
                    style={{
                      top: eventTop(ev.startAt),
                      height: eventHeight(ev.startAt, ev.endAt),
                    }}
                  >
                    <span className="block truncate leading-tight">{ev.title}</span>
                    <span className="block text-[10px] opacity-75 leading-tight">
                      {new Date(ev.startAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
