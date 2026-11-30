'use client';

/**
 * OutboxFilterTabs
 *
 * All / Pending / Done / Rejected filter row. "Done" is delivered items plus
 * approved documents — "Sent" would be a lie for a document.
 * Uses shadcn Tabs primitives from @/components/ui/v2/tabs.
 */

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/v2/tabs';
import { Badge } from '@/components/ui/v2/badge';
import type { OutboxFilterTab } from './types';

interface OutboxFilterTabsProps {
  activeTab: OutboxFilterTab;
  onTabChange: (tab: OutboxFilterTab) => void;
  counts: Record<OutboxFilterTab, number>;
}

const TABS: { value: OutboxFilterTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'done', label: 'Done' },
  { value: 'rejected', label: 'Rejected' },
];

export function OutboxFilterTabs({
  activeTab,
  onTabChange,
  counts,
}: OutboxFilterTabsProps) {
  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => onTabChange(v as OutboxFilterTab)}
    >
      <TabsList className="h-auto gap-0.5 bg-transparent p-0">
        {TABS.map(({ value, label }) => {
          const count = counts[value];
          return (
            <TabsTrigger
              key={value}
              value={value}
              className="h-8 gap-1.5 px-3 text-[12px] data-[state=active]:bg-[var(--surface-2)] data-[state=active]:shadow-none"
            >
              {label}
              {count > 0 && (
                <Badge
                  variant={
                    value === 'pending'
                      ? 'warn'
                      : value === 'done'
                        ? 'positive'
                        : value === 'rejected'
                          ? 'danger'
                          : 'default'
                  }
                  className="h-4 min-w-4 px-1 text-[10px]"
                >
                  {count}
                </Badge>
              )}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
