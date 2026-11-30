import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-[var(--r-lg)] border border-dashed border-[var(--line)] bg-[var(--surface-1)] px-6 py-10 text-center',
        className,
      )}
    >
      {Icon && (
        <div className="grid h-10 w-10 place-items-center rounded-full bg-[var(--surface-2)] text-[var(--ink-2)]">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="font-v2-sans text-[15px] font-semibold leading-5 text-[var(--ink-1)]">
          {title}
        </h3>
        {description && (
          <p className="max-w-md text-[13px] leading-[20px] text-[var(--ink-2)]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
