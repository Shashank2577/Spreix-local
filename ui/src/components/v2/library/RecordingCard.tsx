'use client';

import Link from 'next/link';
import { Play, MoreHorizontal, Trash2, FolderPlus, Share2 } from 'lucide-react';
import { Badge } from '@/components/ui/v2/badge';
import { Avatar, AvatarFallback } from '@/components/ui/v2/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/v2/dropdown-menu';
import { Button } from '@/components/ui/v2/button';
import { cn } from '@/lib/utils';
import type { RecordingListItem } from './types';

/** Stable deterministic gradient per recording id (6 palettes cycling). */
const GRADIENTS = [
  'from-[#2d1b69] to-[#8b5cf6]',
  'from-[#0f4c81] to-[#38bdf8]',
  'from-[#14532d] to-[#4ade80]',
  'from-[#7c2d12] to-[#fb923c]',
  'from-[#4a044e] to-[#e879f9]',
  'from-[#1e3a5f] to-[#60a5fa]',
];

function gradientForId(id: string): string {
  // Sum char codes for stable determinism without crypto
  const sum = Array.from(id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return GRADIENTS[sum % GRADIENTS.length];
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

const AVATAR_COLORS = [
  'bg-violet-500',
  'bg-sky-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-pink-500',
  'bg-orange-500',
];

function avatarColor(index: number): string {
  return AVATAR_COLORS[index % AVATAR_COLORS.length];
}

interface RecordingCardProps {
  recording: RecordingListItem;
  onDelete?: (id: string, title: string) => void;
  onAssignProject?: (id: string, title: string | null) => void;
  onShare?: (id: string, title: string | null) => void;
}

export function RecordingCard({ recording, onDelete, onAssignProject, onShare }: RecordingCardProps) {
  const gradient = gradientForId(recording.id);
  const durationLabel = recording.durationSeconds
    ? formatDuration(recording.durationSeconds)
    : null;

  const displayedParticipants = (recording.participants ?? []).slice(0, 3);
  const overflowCount = (recording.participantCount ?? 0) - displayedParticipants.length;

  return (
    <Link
      href={`/v2/recordings/${recording.id}`}
      className="group flex flex-col rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] transition-all duration-[var(--dur-normal)] hover:shadow-[var(--elev-3)] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      aria-label={`Open recording: ${recording.title ?? 'Untitled'}`}
    >
      {/* Thumbnail */}
      <div
        className={cn(
          'relative w-full h-[140px] rounded-t-[calc(var(--r-lg)-1px)] overflow-hidden bg-gradient-to-br',
          gradient,
        )}
      >
        {/* Play overlay — visible on hover */}
        <div className="absolute inset-0 grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity duration-[var(--dur-normal)]">
          <div className="h-10 w-10 rounded-full bg-white/85 grid place-items-center text-[var(--ink-1)]">
            <Play className="h-4 w-4 ml-0.5" fill="currentColor" />
          </div>
        </div>

        {/* Duration badge */}
        {durationLabel && (
          <span className="absolute bottom-1.5 right-2 rounded bg-black/60 px-1.5 py-0.5 font-v2-mono text-[10px] font-semibold text-white tabular-nums">
            {durationLabel}
          </span>
        )}
      </div>

      {/* Card body */}
      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-[15px] font-medium leading-[1.35] text-[var(--ink-1)]">
            {recording.title ?? 'Untitled Meeting'}
          </h3>

          {/* 3-dot action menu — stop propagation so link doesn't fire */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild onClick={(e) => e.preventDefault()}>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                aria-label="More actions"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(e) => e.preventDefault()}>
              {onShare && (
                <DropdownMenuItem
                  onClick={(e) => {
                    e.preventDefault();
                    onShare(recording.id, recording.title);
                  }}
                >
                  <Share2 className="h-3.5 w-3.5 mr-2" />
                  Share
                </DropdownMenuItem>
              )}
              {onAssignProject && (
                <DropdownMenuItem
                  onClick={(e) => {
                    e.preventDefault();
                    onAssignProject(recording.id, recording.title);
                  }}
                >
                  <FolderPlus className="h-3.5 w-3.5 mr-2" />
                  Assign to project
                </DropdownMenuItem>
              )}
              {onDelete && (
                <DropdownMenuItem
                  className="text-[var(--danger)] focus:text-[var(--danger)]"
                  onClick={(e) => {
                    e.preventDefault();
                    onDelete(recording.id, recording.title ?? 'Untitled');
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-2" />
                  Delete
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Metadata: date · platform · attendees */}
        <p className="text-[12px] leading-[1.4] text-[var(--ink-3)]">
          {[
            recording.startedAt ? formatDate(recording.startedAt) : null,
            recording.platform ? platformLabel(recording.platform) : null,
            recording.participantCount ? `${recording.participantCount} attendee${recording.participantCount !== 1 ? 's' : ''}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>

        {/* Badges row */}
        <div className="flex flex-wrap items-center gap-1 mt-0.5">
          {(recording.decisionCount ?? 0) > 0 && (
            <Badge variant="positive">{recording.decisionCount} decision{recording.decisionCount !== 1 ? 's' : ''}</Badge>
          )}
          {(recording.actionCount ?? 0) > 0 && (
            <Badge variant="default">{recording.actionCount} action{recording.actionCount !== 1 ? 's' : ''}</Badge>
          )}
          {(recording.riskCount ?? 0) > 0 && (
            <Badge variant="warn">{recording.riskCount} risk{recording.riskCount !== 1 ? 's' : ''}</Badge>
          )}
        </div>

        {/* Avatar stack (bottom) */}
        {displayedParticipants.length > 0 && (
          <div className="flex items-center gap-1 mt-auto pt-1">
            <div className="flex -space-x-1.5">
              {displayedParticipants.map((p, i) => (
                <Avatar
                  key={i}
                  className={cn('h-6 w-6 text-[10px] font-bold text-white border-2 border-[var(--surface-1)]', avatarColor(i))}
                >
                  <AvatarFallback className={cn('text-[10px] font-bold text-white', avatarColor(i))}>
                    {getInitials(p.name)}
                  </AvatarFallback>
                </Avatar>
              ))}
              {overflowCount > 0 && (
                <Avatar className="h-6 w-6 border-2 border-[var(--surface-1)]">
                  <AvatarFallback className="text-[10px] font-bold text-[var(--ink-2)] bg-[var(--surface-2)]">
                    +{overflowCount}
                  </AvatarFallback>
                </Avatar>
              )}
            </div>
          </div>
        )}
      </div>
    </Link>
  );
}

/** Format seconds → "HH:MM" or "MM:SS" */
function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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
