'use client';

import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/v2/card';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { cn } from '@/lib/utils';

export interface StatItem {
  label: string;
  value: string | number;
  /** Sub-line below the number, e.g. "63% completion" */
  sub?: string;
  /** Trend text, e.g. "↑ 3" */
  trend?: string;
  /** 'up' | 'down' | 'neutral' */
  trendDir?: 'up' | 'down' | 'neutral';
}

interface StatsGridProps {
  stats: StatItem[];
  isLoading?: boolean;
}

function TrendBadge({
  trend,
  dir,
}: {
  trend: string;
  dir: 'up' | 'down' | 'neutral';
}) {
  return (
    <span
      className={cn(
        'text-[11.5px] font-medium',
        dir === 'up' && 'text-[var(--positive)]',
        dir === 'down' && 'text-[var(--danger)]',
        dir === 'neutral' && 'text-[var(--ink-3)]',
      )}
    >
      {trend}
    </span>
  );
}

function StatCard({ stat }: { stat: StatItem }) {
  return (
    <Card className="group cursor-default transition-all hover:shadow-[var(--elev-2)] hover:border-[var(--ink-4)]">
      <CardContent className="p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-3)]">
          {stat.label}
        </p>
        <p className="mt-1.5 font-v2-serif text-[32px] font-semibold leading-none tracking-tight text-[var(--ink-1)]">
          {stat.value}
        </p>
        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--ink-2)]">
          {stat.sub && <span>{stat.sub}</span>}
          {stat.trend && stat.trendDir && (
            <>
              {stat.sub && <span className="text-[var(--ink-4)]">·</span>}
              <TrendBadge trend={stat.trend} dir={stat.trendDir} />
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function StatCardSkeleton() {
  return (
    <Card>
      <CardContent className="p-4 flex flex-col gap-2">
        <Skeleton className="h-2.5 w-1/3" />
        <Skeleton className="h-7 w-1/2" />
        <Skeleton className="h-2.5 w-2/3" />
      </CardContent>
    </Card>
  );
}

export function StatsGrid({ stats, isLoading = false }: StatsGridProps) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-v2-serif text-[17px] font-medium text-[var(--ink-1)]">
          This week, at a glance
        </h2>
        <Link
          href="/v2/analytics"
          className="text-[12.5px] font-medium text-[var(--accent)] hover:underline"
        >
          Analytics →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {isLoading
          ? Array.from({ length: 4 }).map((_, i) => (
              <StatCardSkeleton key={i} />
            ))
          : stats.map((stat) => (
              <StatCard key={stat.label} stat={stat} />
            ))}
      </div>
    </div>
  );
}
