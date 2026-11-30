'use client';

import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/v2/table';
import { Badge } from '@/components/ui/v2/badge';
import { Skeleton } from '@/components/ui/v2/skeleton';
import type { AgentRunListItem, AgentRun } from './types';

/* ── helpers ────────────────────────────────────────────────────────────── */

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDuration(seconds: number): string {
  if (seconds === 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

type StatusBadgeVariant = 'positive' | 'danger' | 'info';

const STATUS_VARIANT: Record<AgentRun['status'], StatusBadgeVariant> = {
  success: 'positive',
  failed:  'danger',
  running: 'info',
};

const STATUS_LABEL: Record<AgentRun['status'], string> = {
  success: 'Success',
  failed:  'Failed',
  running: 'Running',
};

/* ── loading skeleton ───────────────────────────────────────────────────── */

function LoadingSkeleton() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <TableRow key={i}>
          <TableCell><Skeleton className="h-4 w-24" /></TableCell>
          <TableCell><Skeleton className="h-4 w-40" /></TableCell>
          <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
          <TableCell><Skeleton className="h-4 w-10" /></TableCell>
          <TableCell><Skeleton className="h-4 w-48" /></TableCell>
          <TableCell><Skeleton className="h-4 w-8" /></TableCell>
        </TableRow>
      ))}
    </>
  );
}

/* ── empty state ─────────────────────────────────────────────────────────── */

function EmptyState() {
  return (
    <TableRow>
      <TableCell colSpan={6} className="py-12 text-center">
        <p className="text-[14px] text-[var(--ink-3)]">No runs yet.</p>
        <p className="mt-1 text-[12px] text-[var(--ink-3)]">
          This agent will appear here after its first run.
        </p>
      </TableCell>
    </TableRow>
  );
}

/* ── component ──────────────────────────────────────────────────────────── */

interface RunHistoryListProps {
  agentId: string;
  runs: AgentRunListItem[];
  isLoading?: boolean;
}

export function RunHistoryList({ agentId, runs, isLoading = false }: RunHistoryListProps) {
  return (
    <div className="rounded-lg border border-[var(--line)] overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-[var(--surface-1)]">
            <TableHead className="w-28 text-[12px]">Date</TableHead>
            <TableHead className="text-[12px]">Recording</TableHead>
            <TableHead className="w-24 text-[12px]">Status</TableHead>
            <TableHead className="w-20 text-[12px]">Duration</TableHead>
            <TableHead className="text-[12px]">Preview</TableHead>
            <TableHead className="w-10 text-[12px]" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <LoadingSkeleton />
          ) : runs.length === 0 ? (
            <EmptyState />
          ) : (
            runs.map((run) => (
              <TableRow key={run.id} className="hover:bg-[var(--surface-1)]">
                {/* Date */}
                <TableCell className="text-[13px] text-[var(--ink-2)] whitespace-nowrap">
                  {formatDate(run.startedAt)}
                </TableCell>

                {/* Recording */}
                <TableCell className="max-w-[200px] text-[13px] text-[var(--ink-1)] truncate">
                  {run.recordingTitle}
                </TableCell>

                {/* Status */}
                <TableCell>
                  <Badge variant={STATUS_VARIANT[run.status]}>
                    {STATUS_LABEL[run.status]}
                  </Badge>
                </TableCell>

                {/* Duration */}
                <TableCell className="text-[13px] text-[var(--ink-2)]">
                  {formatDuration(run.duration)}
                </TableCell>

                {/* Preview */}
                <TableCell className="max-w-xs text-[13px] text-[var(--ink-3)] truncate">
                  {run.outputPreview}
                </TableCell>

                {/* Link */}
                <TableCell>
                  <Link
                    href={`/v2/agents/${agentId}/runs/${run.id}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-3)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]"
                    aria-label="View run"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
