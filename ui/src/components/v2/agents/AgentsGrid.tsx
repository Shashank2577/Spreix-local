'use client';

/**
 * AgentsGrid
 *
 * Responsive CSS grid of AgentCards with:
 *   - Filter bar: by category dropdown + by status dropdown
 *   - Sort control
 *   - Loading skeleton (3 placeholder cards)
 *   - Empty state
 *
 * Design reference: redesign/mockups/v2-agents.html (.agents-grid)
 */

import { useState, useMemo } from 'react';
import { Filter, SortAsc } from 'lucide-react';
import { AgentCard } from './AgentCard';
import { Skeleton } from '@/components/ui/v2/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/v2/select';
import type { Agent, AgentRunStatus } from './types';

// ── types ─────────────────────────────────────────────────────────────────────

type SortKey = 'name' | 'lastRun' | 'runCount';

// ── helpers ───────────────────────────────────────────────────────────────────

function sortAgents(agents: Agent[], key: SortKey): Agent[] {
  return [...agents].sort((a, b) => {
    switch (key) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'lastRun': {
        const aTime = a.lastRunAt ? new Date(a.lastRunAt).getTime() : 0;
        const bTime = b.lastRunAt ? new Date(b.lastRunAt).getTime() : 0;
        return bTime - aTime; // most-recent first
      }
      case 'runCount':
        return b.runCount - a.runCount;
      default:
        return 0;
    }
  });
}

// ── skeleton card ─────────────────────────────────────────────────────────────

function AgentCardSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-5">
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-9 rounded-[10px]" />
        <Skeleton className="h-4 w-36" />
      </div>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-4/5" />
      <div className="flex gap-1.5 mt-1">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <div className="flex items-center justify-between pt-2 border-t border-[var(--line)]">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-5 w-14 rounded-full" />
      </div>
    </div>
  );
}

// ── empty state ───────────────────────────────────────────────────────────────

function EmptyAgents({ hasFilters }: { hasFilters: boolean }) {
  return (
    <div className="col-span-full flex flex-col items-center justify-center gap-3 py-16 text-center">
      <span className="text-4xl" aria-hidden="true">🤖</span>
      <p className="font-semibold text-[15px] text-[var(--ink-1)]">
        {hasFilters ? 'No agents match your filters' : 'No agents yet'}
      </p>
      <p className="text-[13px] text-[var(--ink-2)] max-w-sm">
        {hasFilters
          ? 'Try clearing the filters to see all agents.'
          : 'Agents analyse your recordings automatically. Click "Reset defaults" in the top bar to load the built-in system agents (sales, scrum, engineering, leadership, …).'}
      </p>
    </div>
  );
}

// ── component ─────────────────────────────────────────────────────────────────

interface AgentsGridProps {
  agents: Agent[];
  isLoading: boolean;
  /** Called when quick-run button is clicked */
  onQuickRun: (agentId: string) => void;
}

export function AgentsGrid({ agents, isLoading, onQuickRun }: AgentsGridProps) {
  // Filter by the real human-readable categories from the agent's `tags`
  // (sourced from DB `categories[]`, e.g. "Scrum & Agile", "Sales & Client").
  // The synthetic 5-bucket AgentCategory is kept only for badge colour.
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<AgentRunStatus | 'all'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('lastRun');

  // Union of categories across all loaded agents — used to populate the
  // filter dropdown so it always reflects what's actually in the DB.
  const allCategories = useMemo(() => {
    const set = new Set<string>();
    agents.forEach((a) => a.tags?.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [agents]);

  const filtered = useMemo(() => {
    let result = agents;

    if (categoryFilter !== 'all') {
      result = result.filter((a) => a.tags?.includes(categoryFilter));
    }

    if (statusFilter !== 'all') {
      result = result.filter((a) => a.lastRunStatus === statusFilter);
    }

    return sortAgents(result, sortKey);
  }, [agents, categoryFilter, statusFilter, sortKey]);

  const hasFilters = categoryFilter !== 'all' || statusFilter !== 'all';

  return (
    <div className="flex flex-col gap-4">
      {/* Filter / sort bar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Category filter */}
        <div className="flex items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 text-[var(--ink-3)]" aria-hidden="true" />
          <Select
            value={categoryFilter}
            onValueChange={setCategoryFilter}
          >
            <SelectTrigger
              className="h-8 w-48 text-[12px]"
              aria-label="Filter by category"
            >
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {allCategories.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Status filter */}
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as AgentRunStatus | 'all')}
        >
          <SelectTrigger
            className="h-8 w-36 text-[12px]"
            aria-label="Filter by status"
          >
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
            <SelectItem value="running">Running</SelectItem>
            <SelectItem value="idle">Idle</SelectItem>
          </SelectContent>
        </Select>

        {/* Sort */}
        <div className="flex items-center gap-1.5 ml-auto">
          <SortAsc className="h-3.5 w-3.5 text-[var(--ink-3)]" aria-hidden="true" />
          <Select
            value={sortKey}
            onValueChange={(v) => setSortKey(v as SortKey)}
          >
            <SelectTrigger
              className="h-8 w-36 text-[12px]"
              aria-label="Sort agents"
            >
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="lastRun">Last run</SelectItem>
              <SelectItem value="name">Name</SelectItem>
              <SelectItem value="runCount">Run count</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Grid */}
      <div
        className="
          grid gap-4
          grid-cols-1
          sm:grid-cols-2
          lg:grid-cols-3
          xl:grid-cols-4
        "
        aria-label="Agents grid"
      >
        {isLoading ? (
          // Loading skeletons — 3 placeholder cards
          Array.from({ length: 3 }).map((_, i) => (
            <AgentCardSkeleton key={i} />
          ))
        ) : filtered.length === 0 ? (
          <EmptyAgents hasFilters={hasFilters} />
        ) : (
          filtered.map((agent) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              onQuickRun={onQuickRun}
            />
          ))
        )}
      </div>
    </div>
  );
}
