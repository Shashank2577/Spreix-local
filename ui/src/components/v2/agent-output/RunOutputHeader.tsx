'use client';

import Link from 'next/link';
import { Clock, FileVideo } from 'lucide-react';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import type { AgentRun } from './types';

interface RunOutputHeaderProps {
  run: AgentRun;
}

function formatDuration(seconds: number): string {
  if (seconds === 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type StatusConfig = {
  label: string;
  variant: 'positive' | 'danger' | 'info';
};

const STATUS_CONFIG: Record<AgentRun['status'], StatusConfig> = {
  success: { label: 'Success', variant: 'positive' },
  failed:  { label: 'Failed',  variant: 'danger' },
  running: { label: 'Running', variant: 'info' },
};

export function RunOutputHeader({ run }: RunOutputHeaderProps) {
  const { label, variant } = STATUS_CONFIG[run.status];

  return (
    <div className="mb-6 space-y-3">
      {/* Agent name + status row */}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold leading-tight text-[var(--ink-1)]">
          {run.agentName}
        </h1>
        <Badge variant={variant}>{label}</Badge>
      </div>

      {/* Meta row */}
      <div className="flex flex-wrap items-center gap-4 text-[13px] text-[var(--ink-2)]">
        {/* Run date */}
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
          {run.status === 'running' ? 'Running now…' : formatDate(run.startedAt)}
        </span>

        {/* Duration */}
        {run.status !== 'running' && (
          <span className="flex items-center gap-1.5">
            <span className="text-[var(--ink-3)]">·</span>
            {formatDuration(run.duration)} to complete
          </span>
        )}

        {/* Recording chip */}
        <Button
          variant="ghost"
          size="sm"
          className="h-6 gap-1.5 rounded-full border border-[var(--line)] px-2.5 text-[12px] text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          asChild
        >
          <Link href={`/v2/recordings/${run.recordingId}`}>
            <FileVideo className="h-3 w-3 shrink-0" />
            {run.recordingTitle}
          </Link>
        </Button>
      </div>
    </div>
  );
}
