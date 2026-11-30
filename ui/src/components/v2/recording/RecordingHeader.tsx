'use client';

import { useState } from 'react';
import { Share2, Pencil, Trash2, FolderOpen, Users, RefreshCw, Send } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Badge } from '@/components/ui/v2/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/v2/dropdown-menu';
import { ExportMenu } from './ExportMenu';
import { recordingStatusPill, type StatusPillTone } from './status-pill';

// ── types ────────────────────────────────────────────────────────────────────

interface RecordingHeaderProps {
  recordingId: string;
  title: string | null;
  status: string;
  analysisStatus?: string | null;
  startedAt: string | null;
  durationSeconds: number | null;
  participantCount: number | null;
  platform: string | null;
  projectName?: string | null;
  isLive?: boolean;
  hasAnalysis?: boolean;
  isRetrying?: boolean;
  // Modal triggers — each opens the corresponding existing modal
  onShare: () => void;
  onDelete: () => void;
  onAssignProject: () => void;
  onBulkAssign: () => void;
  /** Optional — roadmap 32 · I2/I3: opens the push-to-connector dialog. */
  onPush?: () => void;
  onRetryAnalysis: () => void;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function formatDuration(secs: number | null): string {
  if (!secs) return '—';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m} min`;
  return `${s}s`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const PILL_STYLE: Record<StatusPillTone, { background: string; color: string; dot: string | null }> = {
  live: { background: 'var(--danger-soft)', color: 'var(--danger)', dot: 'bg-[var(--danger)]' },
  warn: { background: 'var(--warn-soft)', color: 'var(--warn)', dot: 'bg-[var(--warn)]' },
  positive: { background: 'var(--positive-soft)', color: 'var(--positive)', dot: 'bg-[var(--positive)]' },
  danger: { background: 'var(--danger-soft)', color: 'var(--danger)', dot: null },
  neutral: { background: 'var(--surface-2)', color: 'var(--ink-3)', dot: null },
};

function StatusBadge({ status, analysisStatus }: { status: string; analysisStatus?: string | null }) {
  const pill = recordingStatusPill(status, analysisStatus);
  const style = PILL_STYLE[pill.tone];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-[var(--r-pill)] px-2.5 py-1 text-[11px] font-medium"
      style={{ background: style.background, color: style.color }}
    >
      {style.dot && (
        <span
          className={`inline-block h-1.5 w-1.5 rounded-full ${style.dot}${pill.pulse ? ' animate-pulse' : ''}`}
        />
      )}
      {pill.label}
    </span>
  );
}

// ── component ────────────────────────────────────────────────────────────────

export function RecordingHeader({
  recordingId,
  title,
  status,
  analysisStatus,
  startedAt,
  durationSeconds,
  participantCount,
  platform,
  projectName,
  isLive,
  hasAnalysis,
  isRetrying,
  onShare,
  onDelete,
  onAssignProject,
  onBulkAssign,
  onPush,
  onRetryAnalysis,
}: RecordingHeaderProps) {
  return (
    <div className="space-y-3">
      {/* Eyebrow / breadcrumb */}
      <div
        className="flex items-center gap-1.5 flex-wrap text-[12px]"
        style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-sans)' }}
      >
        <a href="/v2" className="hover:text-[var(--ink-1)] transition-colors">Library</a>
        <span>›</span>
        {projectName && (
          <>
            <span style={{ color: 'var(--ink-2)' }}>{projectName}</span>
            <span>›</span>
          </>
        )}
        <span style={{ color: 'var(--ink-2)' }}>{title || 'Untitled Meeting'}</span>
        <span style={{ color: 'var(--ink-4)' }}>·</span>
        <span>{formatDate(startedAt)}</span>
        {platform && (
          <>
            <span style={{ color: 'var(--ink-4)' }}>·</span>
            <span>{platform}</span>
          </>
        )}
        <StatusBadge status={status} analysisStatus={analysisStatus} />
      </div>

      {/* Title */}
      <h1
        className="text-[28px] leading-[1.2] font-medium tracking-tight"
        style={{
          fontFamily: 'var(--font-v2-serif)',
          color: 'var(--ink-1)',
        }}
      >
        {title || 'Untitled Meeting'}
      </h1>

      {/* Meta row */}
      <div
        className="flex items-center gap-2 flex-wrap text-[13px]"
        style={{ color: 'var(--ink-2)', fontFamily: 'var(--font-v2-sans)' }}
      >
        <span>{formatDuration(durationSeconds)}</span>
        {participantCount != null && participantCount > 0 && (
          <>
            <span style={{ color: 'var(--ink-4)' }}>·</span>
            <span>{participantCount} attendee{participantCount !== 1 ? 's' : ''}</span>
          </>
        )}
      </div>

      {/* Action toolbar */}
      <div
        className="flex items-center gap-2 flex-wrap pt-1 border-b pb-4"
        style={{ borderColor: 'var(--line)' }}
      >
        {/* Primary: Ask anything (Chat) */}
        <Button
          size="sm"
          className="gap-1.5"
          style={{
            background: 'var(--accent)',
            color: '#fff',
            border: 'none',
            borderRadius: 'var(--r-md)',
            fontFamily: 'var(--font-v2-sans)',
            fontSize: '12.5px',
          }}
          onClick={onShare}
        >
          <Share2 size={13} />
          Share recording
        </Button>

        {/* Export */}
        <ExportMenu recordingId={recordingId} />

        {/* More actions */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="gap-1"
              style={{
                background: 'transparent',
                border: '1px solid var(--line)',
                color: 'var(--ink-2)',
                borderRadius: 'var(--r-md)',
                fontFamily: 'var(--font-v2-sans)',
                fontSize: '12.5px',
              }}
            >
              More ···
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={onAssignProject} className="gap-2">
              <FolderOpen size={14} />
              Assign to project
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onBulkAssign} className="gap-2">
              <Users size={14} />
              Bulk assign items
            </DropdownMenuItem>
            {onPush && (
              <DropdownMenuItem onClick={onPush} className="gap-2">
                <Send size={14} />
                Send to Slack / Notion…
              </DropdownMenuItem>
            )}
            {hasAnalysis && (
              <DropdownMenuItem onClick={onRetryAnalysis} disabled={isRetrying} className="gap-2">
                <RefreshCw size={14} className={isRetrying ? 'animate-spin' : ''} />
                {isRetrying ? 'Retrying…' : 'Retry analysis'}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={onDelete}
              className="gap-2 text-red-600 focus:text-red-600"
            >
              <Trash2 size={14} />
              Delete recording
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
