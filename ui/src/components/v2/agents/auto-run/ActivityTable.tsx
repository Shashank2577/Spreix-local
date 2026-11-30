'use client';

import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/v2/badge';
import type { ActivityRow } from './types';
import { describeCost } from './activity-format';

const STATUS: Record<ActivityRow['status'], { label: string; variant: 'default' | 'positive' | 'warn' | 'danger' | 'info' }> = {
  pending: { label: 'Running', variant: 'info' },
  completed: { label: 'Draft ready', variant: 'positive' },
  nothing_to_draft: { label: 'Nothing to draft', variant: 'default' },
  skipped: { label: 'Skipped', variant: 'warn' },
  failed: { label: 'Failed', variant: 'danger' },
};

const DRAFT_STATUS: Record<string, string> = {
  pending: 'Waiting for your approval',
  approved: 'Approved',
  sent: 'Sent',
  discarded: 'Rejected',
};

/**
 * What agents did on their own, one card per decision (reads the same on a 390px
 * phone as on desktop). A skipped or failed row says why, in words, with the place
 * to fix it, and what the row cost in AI actions.
 */
export function ActivityTable({ rows }: { rows: ActivityRow[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Auto-run activity">
      {rows.map((row) => {
        const status = STATUS[row.status];
        const draftedAt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(
          new Date(row.decidedAt),
        );
        return (
          <li
            key={row.id}
            className="flex flex-col gap-1.5 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 truncate text-[14px] font-medium text-[var(--ink-1)]">{row.agent.name}</span>
              <Badge variant={status.variant}>{status.label}</Badge>
              <span className="ml-auto text-[12px] text-[var(--ink-3)]">{draftedAt}</span>
            </div>

            <p className="break-words text-[13px] text-[var(--ink-2)]">
              {row.meeting.id ? (
                <Link href={`/v2/recordings/${row.meeting.id}`} className="text-[var(--accent)] underline-offset-2 hover:underline">
                  {row.meeting.title}
                </Link>
              ) : (
                <span>{row.meeting.title}</span>
              )}
              {row.rules.length > 0 && <span className="text-[var(--ink-3)]"> · {row.rules.map((r) => r.label).join('; ')}</span>}
            </p>

            <p className="break-words text-[13px] text-[var(--ink-1)]">
              {row.message}
              {row.action && (
                <>
                  {' '}
                  <Link href={row.action.href} className="inline-flex items-center gap-1 text-[var(--accent)] underline-offset-2 hover:underline">
                    {row.action.label}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </>
              )}
            </p>

            <p className="text-[12px] text-[var(--ink-3)]">
              {describeCost(row.aiActions, row.aiActionBreakdown)}
              {row.draft && (
                <>
                  {' · '}
                  <Link href="/v2/outbox" className="underline-offset-2 hover:underline">
                    {DRAFT_STATUS[row.draft.status] ?? row.draft.status}
                  </Link>
                  {row.draft.deliveryError ? ` - ${row.draft.deliveryError}` : ''}
                </>
              )}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
