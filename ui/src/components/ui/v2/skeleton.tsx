import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'animate-v2-shimmer rounded-[var(--r-sm)] bg-[length:200%_100%]',
        '[background-image:linear-gradient(90deg,var(--surface-2)_25%,var(--surface-3)_50%,var(--surface-2)_75%)]',
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
