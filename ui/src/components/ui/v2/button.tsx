'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--r-md)] text-[13px] font-medium transition-all duration-[var(--dur-fast)] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-0)] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        // Primary = dark ink button (mockup .btn-primary)
        primary:
          'bg-[var(--ink-1)] text-[var(--surface-1)] hover:-translate-y-px hover:shadow-[0_4px_12px_rgba(0,0,0,0.15)] active:scale-[0.97]',
        // Accent = orange CTA (mockup .btn-accent)
        accent:
          'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] hover:-translate-y-px hover:shadow-[0_4px_16px_var(--accent-glow)] active:scale-[0.97]',
        // Default alias of accent so shadcn examples "just work"
        default:
          'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:scale-[0.97]',
        secondary:
          'bg-[var(--surface-1)] text-[var(--ink-1)] border border-[var(--line)] hover:bg-[var(--surface-2)] hover:border-[var(--ink-4)]',
        outline:
          'border border-[var(--line)] bg-transparent text-[var(--ink-1)] hover:bg-[var(--surface-2)]',
        ghost: 'text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]',
        destructive:
          'bg-[var(--danger)] text-[var(--on-danger)] hover:opacity-90 active:scale-[0.97]',
        link: 'text-[var(--accent)] underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-7 px-2.5 text-xs rounded-[var(--r-sm)]',
        default: 'h-9 px-3.5',
        lg: 'h-11 px-5 text-[14px]',
        icon: 'h-9 w-9 p-0',
        'icon-sm': 'h-7 w-7 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
