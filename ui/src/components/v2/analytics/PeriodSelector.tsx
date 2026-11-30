'use client';

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/v2/tabs';
import type { AnalyticsPeriod } from './types';

interface PeriodSelectorProps {
  value: AnalyticsPeriod;
  onChange: (period: AnalyticsPeriod) => void;
}

const PERIODS: { value: AnalyticsPeriod; label: string }[] = [
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'This month' },
  { value: 'quarter', label: 'Last 3 months' },
];

export function PeriodSelector({ value, onChange }: PeriodSelectorProps) {
  return (
    <Tabs
      value={value}
      onValueChange={(v) => onChange(v as AnalyticsPeriod)}
    >
      <TabsList className="h-8 gap-0.5 rounded-lg bg-[var(--surface-2)] p-0.5">
        {PERIODS.map((p) => (
          <TabsTrigger
            key={p.value}
            value={p.value}
            className="h-7 rounded-md px-3 text-xs font-medium data-[state=active]:bg-[var(--surface-0)] data-[state=active]:text-[var(--ink-1)] data-[state=active]:shadow-sm"
          >
            {p.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
