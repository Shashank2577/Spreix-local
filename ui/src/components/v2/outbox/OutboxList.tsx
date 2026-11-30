'use client';

/**
 * OutboxList
 *
 * Full list with filter tabs, select-all checkbox, and per-row items.
 * Parent state drives selected IDs and active tab.
 */

import { useRef, type KeyboardEvent } from 'react';
import type { ReactNode } from 'react';
import { Inbox, CheckSquare } from 'lucide-react';
import { Checkbox } from '@/components/ui/v2/checkbox';
import { EmptyState } from '@/components/v2/empty-state';
import { OutboxItemRow, OutboxItemSkeleton } from './OutboxItem';
import { OutboxFilterTabs } from './OutboxFilterTabs';
import { isOutboxActionable } from './adapt';
import type { OutboxItem, OutboxFilterTab, OutboxCounts } from './types';

interface OutboxListProps {
  /** The rows loaded for the current tab and filters. */
  items: OutboxItem[];
  /** The badge on each tab, for the whole outbox (not just the loaded rows). */
  counts: OutboxCounts;
  /** More rows exist beyond the ones loaded. */
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  /** Whether a filter is narrowing the list (changes the empty message). */
  filtered?: boolean;
  /** Optional filter bar rendered between the tabs and the rows. */
  filters?: ReactNode;
  isLoading: boolean;
  activeTab: OutboxFilterTab;
  onTabChange: (tab: OutboxFilterTab) => void;
  selectedIds: Set<string>;
  onSelectToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onOpenItem: (item: OutboxItem) => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onRestore?: (id: string) => void;
}

const TAB_EMPTY_MESSAGES: Record<OutboxFilterTab, { title: string; description: string }> = {
  all: {
    title: 'Your outbox is clear',
    description: 'All drafts have been approved or sent. Spreix will add new ones here after your next meeting.',
  },
  pending: {
    title: 'Nothing pending',
    description: 'No drafts are waiting for your approval right now.',
  },
  done: {
    title: 'Nothing done yet',
    description: 'Emails and tasks that were delivered, and documents you approved, will appear here.',
  },
  rejected: {
    title: 'No rejected items',
    description: 'Items you reject will appear here.',
  },
};

export function OutboxList({
  items,
  counts,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  filtered = false,
  filters,
  isLoading,
  activeTab,
  onTabChange,
  selectedIds,
  onSelectToggle,
  onSelectAll,
  onClearAll,
  onOpenItem,
  onApprove,
  onReject,
  onRestore,
}: OutboxListProps) {
  // Same rule as the Pending tab: a failed delivery is still pending.
  const pendingItems = items.filter(isOutboxActionable);
  const allPendingSelected =
    pendingItems.length > 0 &&
    pendingItems.every((i) => selectedIds.has(i.id));

  const emptyMsg = filtered
    ? { title: 'No drafts match these filters', description: 'Clear a filter to see more of your outbox.' }
    : TAB_EMPTY_MESSAGES[activeTab];

  return (
    <div className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] overflow-hidden">
      {/* Toolbar: tabs + select-all */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5">
        <OutboxFilterTabs
          activeTab={activeTab}
          onTabChange={onTabChange}
          counts={counts}
        />

        {/* Select-all checkbox — only shown when there are pending items */}
        {pendingItems.length > 0 && !isLoading && (
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)] hover:text-[var(--ink-2)]">
            <Checkbox
              checked={allPendingSelected}
              onCheckedChange={allPendingSelected ? onClearAll : onSelectAll}
              aria-label="Select all pending items"
              className="h-3.5 w-3.5"
            />
            {allPendingSelected ? 'Deselect all' : 'Select all'}
          </label>
        )}
      </div>

      {filters}

      {/* List body */}
      <div role="grid" aria-label="Outbox items">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <OutboxItemSkeleton key={i} />
          ))
        ) : items.length === 0 ? (
          <div className="px-4 py-8">
            <EmptyState
              icon={activeTab === 'all' ? Inbox : CheckSquare}
              title={emptyMsg.title}
              description={emptyMsg.description}
            />
          </div>
        ) : (
          items.map((item) => (
            <OutboxItemRow
              key={item.id}
              item={item}
              isSelected={selectedIds.has(item.id)}
              onSelectToggle={onSelectToggle}
              onOpen={onOpenItem}
              onApprove={onApprove}
              onReject={onReject}
              onRestore={onRestore}
            />
          ))
        )}
      </div>

      {hasMore && !isLoading && (
        <div className="border-t border-[var(--line)] px-4 py-3 text-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="text-[12px] font-medium text-[var(--accent)] hover:underline disabled:opacity-60"
          >
            {isLoadingMore ? 'Loading…' : 'Show more'}
          </button>
        </div>
      )}
    </div>
  );
}
