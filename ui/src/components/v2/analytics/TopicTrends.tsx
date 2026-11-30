'use client';

import { Skeleton } from '@/components/ui/v2/skeleton';
import type { TopicTrend } from './types';

interface TopicTrendsProps {
  topics: TopicTrend[];
  isLoading: boolean;
}

const TREND_ICON: Record<TopicTrend['trend'], string> = {
  up: '↑',
  down: '↓',
  flat: '→',
};

const TREND_COLOR: Record<TopicTrend['trend'], string> = {
  up: '#1a7a4a',
  down: '#c23b00',
  flat: 'var(--ink-3)',
};

function EmptyState() {
  return (
    <p className="py-6 text-center text-[13px] text-[var(--ink-3)]">
      No meeting data for this period
    </p>
  );
}

export function TopicTrends({ topics, isLoading }: TopicTrendsProps) {
  if (isLoading) {
    return (
      <div className="flex flex-wrap gap-2">
        {[...Array(8)].map((_, i) => (
          <Skeleton key={i} className="h-6 w-20 rounded-full" />
        ))}
      </div>
    );
  }

  if (!topics.length) return <EmptyState />;

  return (
    <div className="flex flex-wrap gap-2">
      {topics.map((topic) => (
        <div
          key={topic.label}
          className="flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-1)] px-3 py-1"
        >
          <span className="text-[12px] font-medium text-[var(--ink-1)]">
            {topic.label}
          </span>
          <span className="rounded-full bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-2)]">
            {topic.count}
          </span>
          <span
            className="text-[10px] font-bold"
            style={{ color: TREND_COLOR[topic.trend] }}
          >
            {TREND_ICON[topic.trend]}
          </span>
        </div>
      ))}
    </div>
  );
}
