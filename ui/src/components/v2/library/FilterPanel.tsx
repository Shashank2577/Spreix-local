'use client';

/**
 * FilterPanel — sidebar filter for desktop (md+).
 * On mobile this content is rendered inside a Sheet (see MobileFilterSheet).
 *
 * NON-FUNCTIONAL filters are clearly marked with TODO comments and
 * render as disabled UI. They require new query params on GET /api/recordings
 * or new backend endpoints before they can be wired up.
 */

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/v2/button';

// ── Types ──────────────────────────────────────────────────────────────────

/** Platform values come from the existing Recording.platform field. */
const PLATFORMS = ['Google Meet', 'Zoom', 'Teams'] as const;
type Platform = (typeof PLATFORMS)[number];

/** Quick-date filters. Only 'all' and 'this_week' are wired.
 *  Others need backend date-range params — marked as TODO. */
const DATE_FILTERS = [
  { label: 'All time', value: 'all' },
  { label: 'This week', value: 'this_week' },
  { label: 'This month', value: 'this_month' }, // TODO: needs ?from= query param
  { label: 'Last 3 months', value: 'last_3_months' }, // TODO: needs ?from= query param
] as const;
type DateFilter = (typeof DATE_FILTERS)[number]['value'];

export interface FilterState {
  dateFilter: DateFilter;
  platforms: Platform[];
  // TODO: speaker filter — needs /api/recordings?speaker= endpoint (not yet built)
  // TODO: tag filter — needs Recording.tags relation or tag search endpoint
}

interface FilterPanelProps {
  filters: FilterState;
  onChange: (next: Partial<FilterState>) => void;
  onReset: () => void;
  className?: string;
}

export const DEFAULT_FILTERS: FilterState = {
  dateFilter: 'all',
  platforms: [],
};

export function FilterPanel({ filters, onChange, onReset, className }: FilterPanelProps) {
  const hasActiveFilters =
    filters.dateFilter !== 'all' || filters.platforms.length > 0;

  function togglePlatform(p: Platform) {
    const current = filters.platforms;
    const next = current.includes(p)
      ? current.filter((x) => x !== p)
      : [...current, p];
    onChange({ platforms: next });
  }

  return (
    <aside
      className={cn(
        'flex flex-col gap-5 rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-4',
        className,
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[var(--ink-1)]">Filters</span>
        {hasActiveFilters && (
          <button
            onClick={onReset}
            className="text-[12px] text-[var(--accent)] hover:underline"
          >
            Reset all
          </button>
        )}
      </div>

      {/* Date */}
      <FilterSection title="Date">
        <div className="flex flex-col gap-0.5">
          {DATE_FILTERS.map(({ label, value }) => {
            const isActive = filters.dateFilter === value;
            // TODO: 'this_month' and 'last_3_months' need backend query params
            const isTodo = value === 'this_month' || value === 'last_3_months';
            return (
              <button
                key={value}
                onClick={() => !isTodo && onChange({ dateFilter: value as DateFilter })}
                disabled={isTodo}
                className={cn(
                  'flex w-full items-center justify-between rounded-[var(--r-sm)] px-2.5 py-1.5 text-[13px] transition-colors',
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]',
                  isTodo && 'opacity-40 cursor-not-allowed',
                )}
                title={isTodo ? 'TODO: requires backend date-range query param' : undefined}
              >
                {label}
                {isTodo && (
                  <span className="text-[10px] font-medium text-[var(--ink-3)] ml-1">(soon)</span>
                )}
              </button>
            );
          })}
        </div>
      </FilterSection>

      {/* Platform */}
      <FilterSection title="Platform">
        <div className="flex flex-col gap-0.5">
          {PLATFORMS.map((p) => {
            const active = filters.platforms.includes(p);
            return (
              <button
                key={p}
                onClick={() => togglePlatform(p)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-[var(--r-sm)] px-2.5 py-1.5 text-[13px] transition-colors',
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]',
                )}
              >
                <span
                  className={cn(
                    'h-3.5 w-3.5 rounded-sm border flex-shrink-0 grid place-items-center transition-colors',
                    active
                      ? 'bg-[var(--accent)] border-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--surface-0)]',
                  )}
                >
                  {active && (
                    <svg viewBox="0 0 10 8" className="h-2 w-2" fill="none">
                      <path d="M1 4l3 3 5-6" stroke="var(--on-accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                {p}
              </button>
            );
          })}
        </div>
      </FilterSection>

      {/* Speaker filter — TODO placeholder */}
      <FilterSection title="Speakers">
        <div className="rounded-[var(--r-sm)] border border-dashed border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5">
          <p className="text-[12px] text-[var(--ink-3)] leading-[1.5]">
            Filter by speaker coming soon.
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--ink-3)] opacity-70">
            {/* TODO: requires speaker-level filtering endpoint — see 04-backend-gaps.md */}
            Needs GET /api/recordings?speaker= support.
          </p>
        </div>
      </FilterSection>

      {/* Tag filter — TODO placeholder */}
      <FilterSection title="Tags">
        <div className="rounded-[var(--r-sm)] border border-dashed border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5">
          <p className="text-[12px] text-[var(--ink-3)] leading-[1.5]">
            Tag filtering coming soon.
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--ink-3)] opacity-70">
            {/* TODO: requires Recording.tags relation + tag filter query param */}
            Needs tags-on-recording backend support.
          </p>
        </div>
      </FilterSection>

      {/* Apply button (redundant but expected UX) */}
      {hasActiveFilters && (
        <Button variant="ghost" size="sm" onClick={onReset} className="w-full mt-auto text-[13px]">
          Clear all filters
        </Button>
      )}
    </aside>
  );
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
        {title}
      </p>
      {children}
    </div>
  );
}
