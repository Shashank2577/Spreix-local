import { Skeleton } from '@/components/ui/v2/skeleton';

/** Skeleton grid shown while recordings are loading. */
export function LibraryGridSkeleton({ viewMode = 'grid' }: { viewMode?: 'grid' | 'list' }) {
  if (viewMode === 'list') {
    return (
      <div className="flex flex-col gap-1 rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] overflow-hidden">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-4 px-4 py-3 border-b border-[var(--line-2)] last:border-0"
          >
            <Skeleton className="h-8 w-8 rounded-[var(--r-sm)]" />
            <Skeleton className="h-3 flex-1 max-w-[260px]" />
            <Skeleton className="h-3 w-20 hidden sm:block" />
            <Skeleton className="h-3 w-14 hidden md:block" />
            <Skeleton className="h-5 w-16 rounded-full hidden lg:block" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="flex flex-col rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] overflow-hidden"
        >
          <Skeleton className="w-full h-[140px] rounded-none" />
          <div className="flex flex-col gap-2 p-3.5">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
            <div className="flex gap-1.5 mt-1">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
