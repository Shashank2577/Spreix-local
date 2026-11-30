'use client';

import Link from 'next/link';
import { Inbox } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/v2/card';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import { EmptyState } from '@/components/v2/empty-state';
import { Skeleton } from '@/components/ui/v2/skeleton';
import { cn } from '@/lib/utils';

/**
 * Represents a single outbox item awaiting approval.
 * NOTE: The OutboxItem Prisma model does not yet exist (Slice 4 backend work).
 * This component accepts real data when it's available, and can be fed
 * static placeholders in the meantime.
 */
export interface OutboxItem {
  id: string;
  /** Short display label, e.g. "↗" | "L" | "N" | "@" */
  iconLabel: string;
  /** CSS color for the icon label */
  iconColor?: string;
  title: string;
  sub?: string;
  /** 'awaiting' | 'drafting' | 'ready' */
  status: 'awaiting' | 'drafting' | 'ready';
}

function statusBadge(status: OutboxItem['status']) {
  if (status === 'awaiting') return <Badge variant="warn">Awaiting</Badge>;
  if (status === 'ready') return <Badge variant="positive">Ready</Badge>;
  return <Badge variant="default">Drafting</Badge>;
}

function OutboxRow({ item }: { item: OutboxItem }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-[var(--line-2)] px-4 py-2.5 transition-colors last:border-b-0 hover:bg-[var(--surface-2)]">
      {/* Icon */}
      <div
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--r-sm)] bg-[var(--surface-2)] text-[13px] font-semibold"
        style={item.iconColor ? { color: item.iconColor } : undefined}
      >
        {item.iconLabel}
      </div>

      {/* Info */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-[var(--ink-1)]">{item.title}</p>
        {item.sub && (
          <p className="mt-0.5 truncate text-[11px] text-[var(--ink-3)]">{item.sub}</p>
        )}
      </div>

      {/* Status + action */}
      <div className="flex shrink-0 items-center gap-2">
        {statusBadge(item.status)}
        {item.status !== 'drafting' ? (
          <Button
            variant="secondary"
            size="sm"
            className="text-[11.5px]"
            asChild
          >
            {/* No outbox endpoint yet — links to placeholder page */}
            <Link href="/v2/outbox">Approve</Link>
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className="text-[11.5px]" asChild>
            <Link href="/v2/outbox">Open →</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="flex items-center gap-2.5 border-b border-[var(--line-2)] px-4 py-2.5 last:border-b-0">
      <Skeleton className="h-7 w-7 rounded-[var(--r-sm)]" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-2.5 w-1/3" />
      </div>
      <Skeleton className="h-5 w-14 rounded-full" />
      <Skeleton className="h-7 w-16 rounded-[var(--r-sm)]" />
    </div>
  );
}

interface OutboxPreviewProps {
  items: OutboxItem[];
  totalCount?: number;
  isLoading?: boolean;
}

export function OutboxPreview({
  items,
  totalCount,
  isLoading = false,
}: OutboxPreviewProps) {
  const reviewLabel =
    totalCount !== undefined ? `Review all ${totalCount} →` : 'Review all →';

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-row items-center justify-between p-4 pb-3">
        <CardTitle className="font-v2-serif text-[16px] font-medium">
          Outbox
        </CardTitle>
        <Link
          href="/v2/outbox"
          className="text-[12.5px] font-medium text-[var(--accent)] hover:underline"
        >
          {reviewLabel}
        </Link>
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <div>
            {Array.from({ length: 3 }).map((_, i) => (
              <RowSkeleton key={i} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 pb-4">
            <EmptyState
              icon={Inbox}
              title="Outbox is clear"
              description="Drafts your agents prepare will appear here for one-click approval."
            />
          </div>
        ) : (
          <div>
            {items.map((item) => (
              <OutboxRow key={item.id} item={item} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
