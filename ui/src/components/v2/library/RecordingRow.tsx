'use client';

import Link from 'next/link';
import { MoreHorizontal, Trash2, FolderPlus, Play, Share2 } from 'lucide-react';
import { Badge } from '@/components/ui/v2/badge';
import { Avatar, AvatarFallback } from '@/components/ui/v2/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/v2/dropdown-menu';
import { Button } from '@/components/ui/v2/button';
import {
  TableCell,
  TableRow,
} from '@/components/ui/v2/table';
import { cn } from '@/lib/utils';
import type { RecordingListItem } from './types';

const AVATAR_COLORS = [
  'bg-violet-500',
  'bg-sky-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-pink-500',
];

function avatarColor(i: number) {
  return AVATAR_COLORS[i % AVATAR_COLORS.length];
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function platformLabel(platform: string): string {
  const map: Record<string, string> = {
    zoom: 'Zoom',
    teams: 'Teams',
    'microsoft-teams': 'Teams',
    'google-meet': 'Google Meet',
    gmeet: 'Google Meet',
  };
  return map[platform.toLowerCase()] ?? platform;
}

interface RecordingRowProps {
  recording: RecordingListItem;
  onDelete?: (id: string, title: string) => void;
  onAssignProject?: (id: string, title: string | null) => void;
  onShare?: (id: string, title: string | null) => void;
}

export function RecordingRow({ recording, onDelete, onAssignProject, onShare }: RecordingRowProps) {
  const displayedParticipants = (recording.participants ?? []).slice(0, 3);
  const overflowCount = (recording.participantCount ?? 0) - displayedParticipants.length;

  return (
    <TableRow className="group">
      {/* Title */}
      <TableCell className="min-w-0">
        <Link
          href={`/v2/recordings/${recording.id}`}
          className="flex items-center gap-2.5 min-w-0 group/link"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-sm)] bg-[var(--surface-2)] text-[var(--ink-3)] group-hover/link:text-[var(--accent)] transition-colors">
            <Play className="h-3.5 w-3.5" />
          </div>
          <span className="truncate text-[14px] font-medium text-[var(--ink-1)] group-hover/link:text-[var(--accent)] transition-colors">
            {recording.title ?? 'Untitled Meeting'}
          </span>
        </Link>
      </TableCell>

      {/* Date */}
      <TableCell className="font-v2-mono text-[12px] text-[var(--ink-2)] whitespace-nowrap">
        {recording.startedAt ? formatDate(recording.startedAt) : '—'}
      </TableCell>

      {/* Duration */}
      <TableCell className="font-v2-mono text-[12px] text-[var(--ink-2)] whitespace-nowrap">
        {recording.durationSeconds ? formatDuration(recording.durationSeconds) : '—'}
      </TableCell>

      {/* Platform */}
      <TableCell>
        {recording.platform ? (
          <span className="inline-flex items-center rounded-[var(--r-sm)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-2)]">
            {platformLabel(recording.platform)}
          </span>
        ) : (
          <span className="text-[var(--ink-3)] text-[12px]">—</span>
        )}
      </TableCell>

      {/* Badges */}
      <TableCell>
        <div className="flex flex-wrap items-center gap-1">
          {(recording.decisionCount ?? 0) > 0 && (
            <Badge variant="positive">{recording.decisionCount} decision{recording.decisionCount !== 1 ? 's' : ''}</Badge>
          )}
          {(recording.actionCount ?? 0) > 0 && (
            <Badge variant="default">{recording.actionCount} action{recording.actionCount !== 1 ? 's' : ''}</Badge>
          )}
          {(recording.riskCount ?? 0) > 0 && (
            <Badge variant="warn">{recording.riskCount} risk{recording.riskCount !== 1 ? 's' : ''}</Badge>
          )}
          {!(recording.decisionCount) && !(recording.actionCount) && !(recording.riskCount) && (
            <span className="text-[12px] text-[var(--ink-3)]">—</span>
          )}
        </div>
      </TableCell>

      {/* Avatars */}
      <TableCell>
        <div className="flex items-center">
          <div className="flex -space-x-1.5">
            {displayedParticipants.map((p, i) => (
              <Avatar
                key={i}
                className={cn('h-6 w-6 border-2 border-[var(--surface-0)]', avatarColor(i))}
              >
                <AvatarFallback className={cn('text-[10px] font-bold text-white', avatarColor(i))}>
                  {getInitials(p.name)}
                </AvatarFallback>
              </Avatar>
            ))}
            {overflowCount > 0 && (
              <Avatar className="h-6 w-6 border-2 border-[var(--surface-0)]">
                <AvatarFallback className="text-[10px] font-bold text-[var(--ink-2)] bg-[var(--surface-2)]">
                  +{overflowCount}
                </AvatarFallback>
              </Avatar>
            )}
          </div>
          {displayedParticipants.length === 0 && recording.participantCount ? (
            <span className="text-[12px] text-[var(--ink-3)]">{recording.participantCount}</span>
          ) : null}
        </div>
      </TableCell>

      {/* Actions */}
      <TableCell className="text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
              aria-label="More actions"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {onShare && (
              <DropdownMenuItem onClick={() => onShare(recording.id, recording.title)}>
                <Share2 className="h-3.5 w-3.5 mr-2" />
                Share
              </DropdownMenuItem>
            )}
            {onAssignProject && (
              <DropdownMenuItem onClick={() => onAssignProject(recording.id, recording.title)}>
                <FolderPlus className="h-3.5 w-3.5 mr-2" />
                Assign to project
              </DropdownMenuItem>
            )}
            {onDelete && (
              <DropdownMenuItem
                className="text-[var(--danger)] focus:text-[var(--danger)]"
                onClick={() => onDelete(recording.id, recording.title ?? 'Untitled')}
              >
                <Trash2 className="h-3.5 w-3.5 mr-2" />
                Delete
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}
