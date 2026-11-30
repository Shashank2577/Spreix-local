'use client';

import { AlertCircle, RotateCw } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The visible state of a failed data load. React Query only retries once and
 * does not refetch on focus, so a failed query that renders nothing leaves a
 * permanently empty page after a transient blip — pages render this instead,
 * with a retry, so a 500 is never mistaken for "no data".
 */
export function QueryErrorNotice({
  message,
  onRetry,
  className,
}: {
  message?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex items-center gap-3 rounded-[var(--r-md)] border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[13px] text-[var(--danger)]',
        className,
      )}
    >
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1">{message || 'Something went wrong loading this.'}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
        >
          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  );
}
