'use client';

/**
 * AgentCard
 *
 * Displays a single agent in the grid:
 *   - Name, description, category badge
 *   - Last-run timestamp + status badge
 *   - Run count
 *   - Quick-run button (opens RunAgentModal pre-selected to this agent)
 *   - Click card body → router.push('/v2/agents/' + id)
 *
 * Design reference: redesign/mockups/v2-agents.html (.agent-card)
 *                   redesign/mockups/v2-mobile-agents.html (.agent-card)
 */

import { useRouter } from 'next/navigation';
import { Play, Clock, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import { AgentStatusBadge } from './AgentStatusBadge';
import { getAgentIcon } from './agent-icons';
import type { Agent, AgentCategory } from './types';

// ── helpers ───────────────────────────────────────────────────────────────────

function formatRelativeTime(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const CATEGORY_VARIANT: Record<
  AgentCategory,
  'info' | 'warn' | 'accent' | 'positive' | 'default'
> = {
  analysis: 'info',
  extraction: 'accent',
  drafting: 'positive',
  coaching: 'warn',
  custom: 'default',
};

const CATEGORY_LABEL: Record<AgentCategory, string> = {
  analysis: 'Analysis',
  extraction: 'Extraction',
  drafting: 'Drafting',
  coaching: 'Coaching',
  custom: 'Custom',
};

// ── icon colour helpers (match mobile mockup colour palette) ──────────────────

const ICON_BG: Record<AgentCategory, string> = {
  analysis: 'bg-[var(--info-soft)] text-[var(--info)]',
  extraction: 'bg-[var(--accent-soft)] text-[var(--accent)]',
  drafting: 'bg-[var(--positive-soft)] text-[var(--positive)]',
  coaching: 'bg-[var(--warn-soft)] text-[var(--warn)]',
  custom: 'bg-[var(--surface-2)] text-[var(--ink-2)]',
};

// ── component ─────────────────────────────────────────────────────────────────

interface AgentCardProps {
  agent: Agent;
  /** Called when the quick-run button is clicked (parent opens RunAgentModal) */
  onQuickRun: (agentId: string) => void;
}

export function AgentCard({ agent, onQuickRun }: AgentCardProps) {
  const router = useRouter();
  const AgentIcon = getAgentIcon(agent.icon);

  function handleCardClick(e: React.MouseEvent) {
    // Don't navigate when clicking the quick-run button
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    router.push(`/v2/agents/${agent.id}`);
  }

  return (
    <article
      onClick={handleCardClick}
      className="
        group relative flex flex-col gap-3 rounded-[var(--r-lg)]
        border border-[var(--line)] bg-[var(--surface-1)] p-5
        cursor-pointer
        transition-all duration-[var(--dur-normal)]
        hover:-translate-y-0.5 hover:shadow-[var(--elev-3)]
        focus-within:ring-2 focus-within:ring-[var(--accent)] focus-within:ring-offset-1
      "
      aria-label={`Agent: ${agent.name}`}
    >
      {/* Header: icon + name + category badge */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          {/* Icon */}
          <span
            className={`
              inline-flex h-9 w-9 flex-shrink-0 items-center justify-center
              rounded-[10px]
              ${ICON_BG[agent.category]}
            `}
            aria-hidden="true"
          >
            <AgentIcon className="h-4 w-4" />
          </span>

          {/* Name */}
          <h3 className="font-semibold text-[15px] leading-5 text-[var(--ink-1)] truncate">
            {agent.name}
          </h3>
        </div>

        {/* Category badge */}
        <Badge
          variant={CATEGORY_VARIANT[agent.category]}
          className="flex-shrink-0"
        >
          {CATEGORY_LABEL[agent.category]}
        </Badge>
      </div>

      {/* Description */}
      <p className="text-[13px] leading-[1.5] text-[var(--ink-2)] line-clamp-2">
        {agent.description}
      </p>

      {/* Tags */}
      {agent.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {agent.tags.map((tag) => (
            <Badge key={tag} variant="default" className="text-[11px]">
              {tag}
            </Badge>
          ))}
        </div>
      )}

      {/* Footer: last run + status + run count */}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1 border-t border-[var(--line)]">
        <div className="flex items-center gap-2 min-w-0">
          {/* Last run timestamp */}
          {agent.lastRunAt ? (
            <span className="flex items-center gap-1 text-[11px] text-[var(--ink-3)]">
              <Clock className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
              {formatRelativeTime(agent.lastRunAt)}
            </span>
          ) : (
            <span className="text-[11px] text-[var(--ink-3)]">Never run</span>
          )}

          {/* Status badge */}
          <AgentStatusBadge status={agent.lastRunStatus} />
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Run count */}
          {agent.runCount > 0 && (
            <span className="flex items-center gap-1 text-[11px] text-[var(--ink-3)]">
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {agent.runCount}
            </span>
          )}

          {/* Quick-run button */}
          <Button
            variant="ghost"
            size="sm"
            className="
              h-7 w-7 p-0 rounded-[var(--r-sm)]
              opacity-0 group-hover:opacity-100 transition-opacity
              focus:opacity-100
            "
            onClick={(e) => {
              e.stopPropagation();
              onQuickRun(agent.id);
            }}
            aria-label={`Run ${agent.name}`}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </article>
  );
}
