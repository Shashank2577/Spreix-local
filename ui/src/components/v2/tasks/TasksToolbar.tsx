'use client';

/**
 * TasksToolbar — filter bar above the tasks table.
 *
 * Controls: status filter tabs · priority filter · assignee filter
 *           · search input · sort dropdown
 *
 * Design target: redesign/mockups/v2-tasks.html (filter pills row)
 *                redesign/mockups/v2-mobile-tasks.html (filter-tabs)
 */

import { Search, X } from 'lucide-react';
import { type TaskStatus, type TaskPriority } from './types';
import { cn } from '@/lib/utils';

/* ── types ──────────────────────────────────────────────────────────────── */

export type StatusFilter = 'all' | TaskStatus;
export type PriorityFilter = 'all' | TaskPriority;
export type SortKey = 'dueDate' | 'createdAt' | 'priority' | 'title';

export interface TasksFilters {
  statusFilter: StatusFilter;
  priorityFilter: PriorityFilter;
  assigneeId: string;
  search: string;
  sortKey: SortKey;
}

interface TasksToolbarProps {
  filters: TasksFilters;
  onFiltersChange: (filters: TasksFilters) => void;
  /** Unique assignees available for filtering */
  assignees: Array<{ id: string; name: string }>;
  counts: {
    all: number;
    open: number;
    in_progress: number;
    done: number;
    overdue: number;
  };
}

/* ── tab config ─────────────────────────────────────────────────────────── */

const STATUS_TABS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'done', label: 'Done' },
];

/* ── component ──────────────────────────────────────────────────────────── */

export function TasksToolbar({
  filters,
  onFiltersChange,
  assignees,
  counts,
}: TasksToolbarProps) {
  function update(patch: Partial<TasksFilters>) {
    onFiltersChange({ ...filters, ...patch });
  }

  const tabCountKey: Record<StatusFilter, number> = {
    all: counts.all,
    open: counts.open,
    in_progress: counts.in_progress,
    done: counts.done,
    overdue: counts.overdue,
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Status filter tabs — scrollable on mobile */}
      <div className="flex gap-1 overflow-x-auto scrollbar-none pb-px">
        {STATUS_TABS.map((tab) => {
          const count = tabCountKey[tab.key];
          const isActive = filters.statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => update({ statusFilter: tab.key })}
              className={cn(
                'flex-shrink-0 px-3 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap transition-colors min-h-[32px]',
                isActive
                  ? 'bg-[var(--ink-1)] text-[var(--surface-0)]'
                  : 'border border-[var(--line)] text-[var(--ink-3)] hover:bg-[var(--surface-2)]',
              )}
            >
              {tab.label}
              {count > 0 && (
                <span
                  className={cn(
                    'ml-1.5 text-[10px]',
                    isActive ? 'opacity-70' : 'opacity-60',
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Second row: search + secondary filters + sort */}
      <div className="flex flex-wrap gap-2 items-center">
        {/* Search */}
        <div className="relative flex-1 min-w-[160px] max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--ink-3)] pointer-events-none" />
          <input
            type="search"
            placeholder="Search tasks…"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
            className={cn(
              'w-full pl-8 pr-7 py-1.5 text-[12px] rounded border border-[var(--line)]',
              'bg-[var(--surface-1)] text-[var(--ink-1)] placeholder:text-[var(--ink-3)]',
              'focus:outline-none focus:ring-1 focus:ring-[var(--accent)]',
            )}
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => update({ search: '' })}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-1)]"
              aria-label="Clear search"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Priority filter */}
        <select
          value={filters.priorityFilter}
          onChange={(e) =>
            update({ priorityFilter: e.target.value as PriorityFilter })
          }
          className={cn(
            'text-[12px] font-medium px-2 py-1.5 rounded border border-[var(--line)]',
            'bg-[var(--surface-1)] text-[var(--ink-2)]',
            'focus:outline-none focus:ring-1 focus:ring-[var(--accent)]',
          )}
        >
          <option value="all">Priority: all</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        {/* Assignee filter */}
        {assignees.length > 0 && (
          <select
            value={filters.assigneeId}
            onChange={(e) => update({ assigneeId: e.target.value })}
            className={cn(
              'text-[12px] font-medium px-2 py-1.5 rounded border border-[var(--line)]',
              'bg-[var(--surface-1)] text-[var(--ink-2)]',
              'focus:outline-none focus:ring-1 focus:ring-[var(--accent)]',
            )}
          >
            <option value="">Assignee: all</option>
            {assignees.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}

        {/* Sort */}
        <select
          value={filters.sortKey}
          onChange={(e) => update({ sortKey: e.target.value as SortKey })}
          className={cn(
            'ml-auto text-[12px] font-medium px-2 py-1.5 rounded border border-[var(--line)]',
            'bg-[var(--surface-1)] text-[var(--ink-2)]',
            'focus:outline-none focus:ring-1 focus:ring-[var(--accent)]',
          )}
        >
          <option value="dueDate">Sort: due date</option>
          <option value="createdAt">Sort: created</option>
          <option value="priority">Sort: priority</option>
          <option value="title">Sort: title</option>
        </select>
      </div>
    </div>
  );
}
