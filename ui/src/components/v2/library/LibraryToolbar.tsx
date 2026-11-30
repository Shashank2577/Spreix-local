'use client';

import { Search, LayoutGrid, List, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/v2/dropdown-menu';
import { cn } from '@/lib/utils';

export type ViewMode = 'grid' | 'list';
export type SortOption = 'date_desc' | 'date_asc' | 'title_asc' | 'duration_desc';

const SORT_LABELS: Record<SortOption, string> = {
  date_desc: 'Newest first',
  date_asc:  'Oldest first',
  title_asc: 'Title A–Z',
  duration_desc: 'Longest first',
};

interface LibraryToolbarProps {
  search: string;
  onSearchChange: (v: string) => void;
  viewMode: ViewMode;
  onViewModeChange: (v: ViewMode) => void;
  sort: SortOption;
  onSortChange: (v: SortOption) => void;
  /** Called when the mobile filter button is tapped. */
  onOpenFilters?: () => void;
  /** Active filter chips rendered below the toolbar (optional slot). */
  filterChips?: React.ReactNode;
  /** Total count shown after the title. */
  totalCount?: number;
  /** Org-wide search results dropdown, rendered under the search input. */
  searchDropdown?: React.ReactNode;
}

export function LibraryToolbar({
  search,
  onSearchChange,
  viewMode,
  onViewModeChange,
  sort,
  onSortChange,
  onOpenFilters,
  filterChips,
  totalCount,
  searchDropdown,
}: LibraryToolbarProps) {
  return (
    <div className="flex flex-col gap-3">
      {/* Row 1: title + controls */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
          <Input
            type="text"
            placeholder="Search recordings…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-9 pr-8 h-9 text-[13px]"
          />
          {search && (
            <button
              aria-label="Clear search"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-1)] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {searchDropdown}
        </div>

        {/* Sort dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 text-[13px] h-9"
              aria-label="Sort recordings"
            >
              {SORT_LABELS[sort]}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(Object.entries(SORT_LABELS) as [SortOption, string][]).map(([key, label]) => (
              <DropdownMenuItem
                key={key}
                onClick={() => onSortChange(key)}
                className={cn(key === sort && 'font-medium text-[var(--accent)]')}
              >
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* View toggle: grid / list — hidden on mobile, visible md+ */}
        <div className="hidden md:flex items-center gap-0.5 rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-1)] p-0.5">
          <button
            onClick={() => onViewModeChange('grid')}
            className={cn(
              'h-7 w-7 grid place-items-center rounded-[4px] transition-colors',
              viewMode === 'grid'
                ? 'bg-[var(--surface-0)] text-[var(--ink-1)] shadow-[var(--elev-1)]'
                : 'text-[var(--ink-3)] hover:text-[var(--ink-2)]',
            )}
            aria-label="Grid view"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onViewModeChange('list')}
            className={cn(
              'h-7 w-7 grid place-items-center rounded-[4px] transition-colors',
              viewMode === 'list'
                ? 'bg-[var(--surface-0)] text-[var(--ink-1)] shadow-[var(--elev-1)]'
                : 'text-[var(--ink-3)] hover:text-[var(--ink-2)]',
            )}
            aria-label="List view"
          >
            <List className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Filter button — mobile only */}
        {onOpenFilters && (
          <Button
            variant="outline"
            size="sm"
            className="md:hidden shrink-0 h-9"
            onClick={onOpenFilters}
            aria-label="Open filters"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5" />
            Filter
          </Button>
        )}
      </div>

      {/* Row 2: filter chips (passed from parent) */}
      {filterChips && <div className="flex flex-wrap gap-1.5">{filterChips}</div>}
    </div>
  );
}
