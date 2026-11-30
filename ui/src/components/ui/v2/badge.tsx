import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[var(--r-pill)] border px-2 h-5 text-[11px] font-medium leading-none transition-colors',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--surface-2)] text-[var(--ink-2)] border-[var(--line)]',
        accent:
          'bg-[var(--accent-soft)] text-[var(--accent)] border-transparent',
        positive:
          'bg-[var(--positive-soft)] text-[var(--positive)] border-transparent',
        warn:
          'bg-[var(--warn-soft)] text-[var(--warn)] border-transparent',
        danger:
          'bg-[var(--danger-soft)] text-[var(--danger)] border-transparent',
        info:
          'bg-[var(--info-soft)] text-[var(--info)] border-transparent',
        live:
          'bg-[var(--accent-soft)] text-[var(--accent)] border-transparent',
        outline:
          'bg-transparent text-[var(--ink-2)] border-[var(--line)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
