import { Skeleton } from '@/components/ui/v2/skeleton';

/** Placeholder for a chart while its (code-split) recharts bundle loads. */
export function ChartSkeleton() {
  return <Skeleton className="h-52 w-full rounded-[var(--r-md)]" />;
}
