'use client';

import { Skeleton } from '@/components/ui/v2/skeleton';
import type { MeetingStats } from './types';

interface StatsOverviewProps {
  stats: MeetingStats | null;
  isLoading: boolean;
}

interface StatCardProps {
  label: string;
  value: string;
  delta: number;
  deltaLabel?: string;
  isLoading: boolean;
}

function DeltaBadge({ delta, label }: { delta: number; label?: string }) {
  if (delta === 0) return null;
  const isUp = delta > 0;
  return (
    <span
      className={`mt-1 inline-flex items-center gap-0.5 text-[11px] font-semibold ${
        isUp ? 'text-[#1a7a4a]' : 'text-[#c23b00]'
      }`}
    >
      {isUp ? '↑' : '↓'} {Math.abs(delta)}
      {label ? ` ${label}` : ''}
    </span>
  );
}

function StatCard({ label, value, delta, deltaLabel, isLoading }: StatCardProps) {
  return (
    <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-3)]">
        {label}
      </p>
      {isLoading ? (
        <>
          <Skeleton className="mt-2 h-8 w-20" />
          <Skeleton className="mt-1.5 h-3 w-14" />
        </>
      ) : (
        <>
          <p className="mt-1.5 font-serif text-[28px] font-medium leading-8 text-[var(--ink-1)]">
            {value}
          </p>
          <DeltaBadge delta={delta} label={deltaLabel} />
        </>
      )}
    </div>
  );
}

export function StatsOverview({ stats, isLoading }: StatsOverviewProps) {
  const completionPct =
    stats && stats.actionItemsCreated > 0
      ? Math.round((stats.actionItemsCompleted / stats.actionItemsCreated) * 100)
      : 0;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <StatCard
        label="Meetings recorded"
        value={stats ? String(stats.totalMeetings) : '—'}
        delta={stats?.deltasMeetings ?? 0}
        deltaLabel="vs prior period"
        isLoading={isLoading}
      />
      <StatCard
        label="Hours captured"
        value={stats ? `${stats.totalHours.toFixed(1)}h` : '—'}
        delta={stats?.deltasHours ?? 0}
        deltaLabel="h vs prior"
        isLoading={isLoading}
      />
      <StatCard
        label="Action items"
        value={
          stats
            ? `${stats.actionItemsCreated} · ${completionPct}%`
            : '—'
        }
        delta={stats?.deltasActionItems ?? 0}
        isLoading={isLoading}
      />
      <StatCard
        label="Decisions captured"
        value={stats ? String(stats.decisionsCaptures) : '—'}
        delta={stats?.deltasDecisions ?? 0}
        isLoading={isLoading}
      />
    </div>
  );
}
