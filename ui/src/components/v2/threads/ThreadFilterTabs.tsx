'use client';

import { cn } from '@/lib/utils';
import type { ThreadFilter } from './ThreadList';

interface FilterTab {
  key: ThreadFilter;
  label: string;
  count?: number;
}

const TABS: FilterTab[] = [
  { key: 'all',       label: 'All' },
  { key: 'unread',    label: 'Unread' },
  { key: 'mentions',  label: 'Mentions' },
  { key: 'following', label: 'Following' },
];

interface ThreadFilterTabsProps {
  active: ThreadFilter;
  unreadCount?: number;
  onChange: (filter: ThreadFilter) => void;
}

export function ThreadFilterTabs({ active, unreadCount = 0, onChange }: ThreadFilterTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Thread filters"
      className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        const badge = tab.key === 'unread' && unreadCount > 0 ? unreadCount : undefined;

        return (
          <button
            key={tab.key}
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            className={cn(
              'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
              isActive
                ? 'border-[var(--ink-1)] bg-[var(--ink-1)] text-[var(--surface-0)]'
                : 'border-[var(--line)] bg-transparent text-[var(--ink-3)] hover:border-[var(--ink-3)] hover:text-[var(--ink-2)]',
            )}
          >
            {tab.label}
            {badge !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none',
                  isActive
                    ? 'bg-[var(--surface-0)] text-[var(--ink-1)]'
                    : 'bg-[var(--info-subtle,#DBEAFE)] text-[var(--info,#1D4ED8)] dark:bg-[#1E3A5F] dark:text-[#93C5FD]',
                )}
              >
                {badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
