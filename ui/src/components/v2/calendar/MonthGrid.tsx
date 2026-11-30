'use client';

import { useMemo } from 'react';
import { EventChip } from './EventChip';
import type { CalendarEvent } from './types';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_VISIBLE_CHIPS = 3;

interface MonthGridProps {
  year: number;
  month: number; // 0-indexed
  events: CalendarEvent[];
  onSelectDay: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent) => void;
}

function buildCalendarDays(year: number, month: number): (Date | null)[] {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startPad = firstDay.getDay(); // 0=Sun
  const endPad = 6 - lastDay.getDay();

  const days: (Date | null)[] = [];
  for (let i = 0; i < startPad; i++) days.push(null);
  for (let d = 1; d <= lastDay.getDate(); d++) days.push(new Date(year, month, d));
  for (let i = 0; i < endPad; i++) days.push(null);
  return days;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function eventsByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    const key = ev.startAt.slice(0, 10); // "YYYY-MM-DD"
    const arr = map.get(key) ?? [];
    arr.push(ev);
    map.set(key, arr);
  }
  return map;
}

export function MonthGrid({
  year,
  month,
  events,
  onSelectDay,
  onSelectEvent,
}: MonthGridProps) {
  const today = new Date();
  const days = useMemo(() => buildCalendarDays(year, month), [year, month]);
  const evMap = useMemo(() => eventsByDay(events), [events]);

  return (
    <div className="w-full">
      {/* Header row */}
      <div className="grid grid-cols-7 mb-1">
        {DAY_NAMES.map((d) => (
          <div
            key={d}
            className="text-center text-[11px] font-600 uppercase tracking-wider text-[var(--ink-3)] pb-2"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7 border-l border-t border-[var(--line)]">
        {days.map((date, idx) => {
          if (!date) {
            return (
              <div
                key={`pad-${idx}`}
                className="border-r border-b border-[var(--line)] min-h-[96px] bg-[var(--surface-2)]/30"
              />
            );
          }

          const isToday = isSameDay(date, today);
          const dayKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
          const dayEvents = evMap.get(dayKey) ?? [];
          const overflow = dayEvents.length - MAX_VISIBLE_CHIPS;

          return (
            <div
              key={dayKey}
              onClick={() => onSelectDay(date)}
              className={[
                'border-r border-b border-[var(--line)] min-h-[96px] p-1.5 cursor-pointer',
                'transition-colors hover:bg-[var(--surface-2)]/50',
              ].join(' ')}
            >
              {/* Date number */}
              <span
                className={[
                  'inline-flex w-6 h-6 items-center justify-center rounded-full',
                  'text-[13px] font-semibold mb-1 select-none',
                  isToday
                    ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                    : 'text-[var(--ink-2)]',
                ].join(' ')}
              >
                {date.getDate()}
              </span>

              {/* Event chips */}
              <div className="flex flex-col gap-0.5">
                {dayEvents.slice(0, MAX_VISIBLE_CHIPS).map((ev) => (
                  <EventChip
                    key={ev.id}
                    event={ev}
                    onClick={() => onSelectEvent(ev)}
                  />
                ))}
                {overflow > 0 && (
                  <span className="text-[10px] font-medium text-[var(--ink-3)] pl-1">
                    +{overflow} more
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
