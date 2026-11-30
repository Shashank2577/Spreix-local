'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { Skeleton } from '@/components/ui/v2/skeleton';
import type { ActivityDataPoint } from './types';

interface MeetingActivityChartProps {
  data: ActivityDataPoint[];
  isLoading: boolean;
}

const ACCENT = 'var(--accent)';
const GRID_COLOR = 'var(--line)';

function EmptyState() {
  return (
    <div className="flex h-48 items-center justify-center rounded-[var(--r-md)] border border-dashed border-[var(--line)]">
      <p className="text-[13px] text-[var(--ink-3)]">
        No meeting data for this period
      </p>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-0)] px-3 py-2 text-[12px] shadow-md">
      <p className="font-semibold text-[var(--ink-1)]">{label}</p>
      <p className="text-[var(--ink-2)]">
        {payload[0].value} meeting{payload[0].value !== 1 ? 's' : ''}
      </p>
    </div>
  );
}

export function MeetingActivityChart({
  data,
  isLoading,
}: MeetingActivityChartProps) {
  if (isLoading) {
    return <Skeleton className="h-52 w-full rounded-[var(--r-md)]" />;
  }

  const hasData = data.some((d) => (d.meetings ?? 0) > 0);
  if (!hasData) return <EmptyState />;

  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 4, right: 4, left: -20, bottom: 0 }}
          barCategoryGap="30%"
        >
          <CartesianGrid
            vertical={false}
            stroke={GRID_COLOR}
            strokeOpacity={0.6}
          />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: 'var(--ink-3)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: 'var(--ink-3)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: 'var(--surface-2)' }} />
          <Bar dataKey="meetings" radius={[4, 4, 0, 0]}>
            {data.map((_, i) => (
              <Cell key={i} fill={ACCENT} fillOpacity={0.85} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
