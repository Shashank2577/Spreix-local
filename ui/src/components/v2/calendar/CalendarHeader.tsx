'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import type { CalendarView } from './types';

interface CalendarHeaderProps {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
  label: string; // e.g. "May 2026" or "May 12 – 18, 2026"
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}

const VIEW_OPTIONS: { value: CalendarView; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];

export function CalendarHeader({
  view,
  onViewChange,
  label,
  onPrev,
  onNext,
  onToday,
}: CalendarHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
      {/* Left: nav controls */}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={onPrev}
          aria-label="Previous"
          className="h-8 w-8 p-0"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>

        <span
          className="text-[15px] font-semibold text-[var(--ink-1)] min-w-[140px] text-center select-none"
          aria-live="polite"
        >
          {label}
        </span>

        <Button
          variant="ghost"
          size="sm"
          onClick={onNext}
          aria-label="Next"
          className="h-8 w-8 p-0"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={onToday}
          className="ml-1 h-8 px-3 text-[13px]"
        >
          Today
        </Button>
      </div>

      {/* Right: view toggle */}
      <div
        role="group"
        aria-label="Calendar view"
        className="flex rounded-[var(--r-md)] border border-[var(--line)] overflow-hidden"
      >
        {VIEW_OPTIONS.map(({ value, label: optLabel }) => (
          <button
            key={value}
            onClick={() => onViewChange(value)}
            aria-pressed={view === value}
            className={[
              'px-3 h-8 text-[13px] font-medium transition-colors cursor-pointer',
              'border-r border-[var(--line)] last:border-r-0',
              view === value
                ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                : 'bg-[var(--surface-0)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]',
            ].join(' ')}
          >
            {optLabel}
          </button>
        ))}
      </div>
    </div>
  );
}
