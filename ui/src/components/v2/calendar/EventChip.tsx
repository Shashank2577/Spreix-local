'use client';

import { memo } from 'react';
import type { CalendarEvent, MeetingStatus } from './types';

/** Returns the Tailwind / CSS-var classes for each status */
function statusClasses(status: MeetingStatus): string {
  switch (status) {
    case 'live':
      return 'bg-red-500 text-white';
    case 'completed':
      return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300';
    case 'cancelled':
      return 'bg-[var(--surface-2)] text-[var(--ink-3)] line-through';
    case 'scheduled':
    default:
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300';
  }
}

function statusDotClasses(status: MeetingStatus): string {
  switch (status) {
    case 'live':
      return 'bg-red-400 animate-pulse';
    case 'completed':
      return 'bg-green-500';
    case 'cancelled':
      return 'bg-[var(--ink-3)]';
    case 'scheduled':
    default:
      return 'bg-blue-500';
  }
}

interface EventChipProps {
  event: CalendarEvent;
  onClick?: () => void;
}

// ⚡ Bolt: Wrapped EventChip with memo to prevent unnecessary re-renders in MonthGrid
// This is important because MonthGrid renders up to 3 chips per day (up to ~100 chips total)
// and updates to selected days/events shouldn't re-render all chips
export const EventChip = memo(function EventChip({ event, onClick }: EventChipProps) {
  return (
    <button
      onClick={onClick}
      title={event.title}
      className={[
        'w-full flex items-center gap-1 rounded px-1.5 py-0.5 text-left',
        'text-[11px] font-medium leading-4 cursor-pointer transition-opacity',
        'hover:opacity-80 focus-visible:outline-none focus-visible:ring-1',
        'focus-visible:ring-[var(--accent)]',
        statusClasses(event.status),
      ].join(' ')}
    >
      <span
        className={[
          'inline-block w-1.5 h-1.5 rounded-full flex-shrink-0',
          statusDotClasses(event.status),
        ].join(' ')}
        aria-hidden
      />
      <span className="truncate">{event.title}</span>
    </button>
  );
});
