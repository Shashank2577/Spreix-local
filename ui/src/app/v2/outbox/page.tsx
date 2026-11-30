'use client';

/**
 * V2 Outbox page.
 *
 * Route: /v2/outbox
 * Design target: redesign/mockups/v2-outbox.html (desktop)
 *                redesign/mockups/v2-mobile-outbox.html (mobile)
 *
 * Wired to the real backend:
 *   GET    /api/outbox            → list (newest first, paginated; meta.waiting,
 *                                   meta.oldestWaitingAt, meta.counts for the
 *                                   tab badges, meta.facets for the filters).
 *                                   The tab and every filter are query
 *                                   parameters, so they reach the whole outbox,
 *                                   and "Show more" pages through it (spec 001
 *                                   FR-017: an old draft is never out of reach).
 *   PUT    /api/outbox/[id]/draft → save the owner's edits to a pending draft
 *   PATCH  /api/outbox/[id]       → status transition ({ status } only)
 *
 * The primary action is ONE PATCH: an email, task export or Slack/Notion post
 * goes straight to 'sent' (the server approves, delivers and only then writes
 * 'sent'), a document goes to 'approved'. Unsaved edits are saved first, in the
 * same click. A failed delivery leaves the item 'approved' with deliveryError,
 * which renders as "Failed" with a retry — never as "Sent". Nothing leaves
 * Spreix until the owner approves (spec 001 FR-012). The backend ↔ UI status
 * mapping lives in components/v2/outbox/adapt.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useMemo, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { useAuth } from '@/hooks/use-auth';
import { OutboxList } from '@/components/v2/outbox/OutboxList';
import { OutboxItemDetail } from '@/components/v2/outbox/OutboxItemDetail';
import { OutboxFilters } from '@/components/v2/outbox/OutboxFilters';
import {
  adaptOutboxItem,
  approveTransition,
  initialDraftState,
  isDraftSendable,
  isOutboxActionable,
  outboxQuery,
  requiredConnection,
  TASK_PROVIDERS,
  type ApiOutboxItem,
  type OutboxFilters as OutboxFilterState,
} from '@/components/v2/outbox/adapt';
import type {
  OutboxItem,
  OutboxCounts,
  OutboxFacets,
  OutboxFilterTab,
  TaskExportProvider,
} from '@/components/v2/outbox/types';

interface OutboxPage {
  page: number;
  items: OutboxItem[];
  hasMore: boolean;
  /** Drafts awaiting review, and since when the oldest has been waiting. */
  waiting: number;
  oldestWaitingAt: string | null;
  counts: OutboxCounts;
  facets: OutboxFacets | null;
}

const NO_COUNTS: OutboxCounts = { all: 0, pending: 0, done: 0, rejected: 0 };

async function fetchOutbox(tab: OutboxFilterTab, filters: OutboxFilterState, page: number): Promise<OutboxPage> {
  const res = await spreixFetch(`/api/outbox?${outboxQuery(tab, filters, page)}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? 'Failed to load outbox');
  return {
    page,
    items: ((body?.data ?? []) as ApiOutboxItem[]).map((row) => adaptOutboxItem(row)),
    hasMore: body?.meta?.hasMore === true,
    waiting: typeof body?.meta?.waiting === 'number' ? body.meta.waiting : 0,
    oldestWaitingAt: typeof body?.meta?.oldestWaitingAt === 'string' ? body.meta.oldestWaitingAt : null,
    counts: { ...NO_COUNTS, ...(body?.meta?.counts ?? {}) },
    facets: body?.meta?.facets ?? null,
  };
}

/** Which providers this user has connected — export targets, and Slack/Notion for posts. */
async function fetchConnectedProviders(): Promise<string[]> {
  const res = await spreixFetch('/api/connections');
  if (!res.ok) return [];
  const body = await res.json().catch(() => null);
  return ((body?.connections ?? []) as Array<{ provider?: string }>)
    .map((c) => c.provider)
    .filter((p): p is string => typeof p === 'string');
}

/** Saves the owner's edits to a pending draft. */
async function putDraft(id: string, edit: Record<string, unknown>): Promise<void> {
  const res = await spreixFetch(`/api/outbox/${id}/draft`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(edit),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? body?.error ?? 'Could not save the draft');
}

interface TaskExportTarget {
  provider: TaskExportProvider;
  projectId?: string;
}

async function patchStatus(
  id: string,
  status: string,
  exportTarget?: TaskExportTarget,
): Promise<void> {
  const res = await spreixFetch(`/api/outbox/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    // The connector target only means anything on the delivering transition.
    body: JSON.stringify({ status, ...(status === 'sent' && exportTarget ? { exportTarget } : {}) }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? body?.error ?? 'Update failed');
}

/* ── page ─────────────────────────────────────────────────────────────────── */

export default function OutboxPage() {
  const { isLoading: authLoading, user, logout } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<OutboxFilterTab>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [openItemId, setOpenItemId] = useState<string | null>(null);

  const [filters, setFilters] = useState<OutboxFilterState>({});

  const {
    data,
    isLoading,
    error,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    // The tab and filters are part of the key: changing one asks the server.
    queryKey: ['outbox', 'list', activeTab, filters],
    queryFn: ({ pageParam }) => fetchOutbox(activeTab, filters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 15_000,
    // A delivery in flight elsewhere (another tab, a double click) settles
    // within seconds; poll only while one is showing so "Sending…" resolves.
    refetchInterval: (query) =>
      query.state.data?.pages.some((p) => p.items.some((item) => item.status === 'sending')) ? 5_000 : false,
  });
  const items = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  // Waiting, counts and filter choices describe the whole outbox; the first page carries them.
  const page = data?.pages[0];
  const filtersActive = Boolean(filters.type || filters.agentId || filters.recordingId || filters.automaticOnly);

  // Populates the task_export target picker and tells a Slack/Notion post
  // whether its connection exists.
  const { data: connected = [] } = useQuery({
    queryKey: ['outbox', 'connected-providers'],
    queryFn: fetchConnectedProviders,
    staleTime: 5 * 60_000,
  });
  const connectedProviders = useMemo(() => new Set(connected), [connected]);
  const taskConnectors = useMemo(
    () => TASK_PROVIDERS.filter((provider) => connectedProviders.has(provider)),
    [connectedProviders],
  );

  const transition = useMutation({
    mutationFn: async ({
      id,
      status,
      exportTarget,
      draftEdit,
    }: {
      id: string;
      status: 'approved' | 'sent' | 'discarded';
      exportTarget?: TaskExportTarget;
      draftEdit?: Record<string, unknown>;
    }) => {
      // Unsaved edits are saved first, so what is delivered is what is on screen.
      if (draftEdit) await putDraft(id, draftEdit);
      await patchStatus(id, status, exportTarget);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['outbox'] }),
    onError: () => queryClient.invalidateQueries({ queryKey: ['outbox'] }),
  });

  const saveDraft = useMutation({
    mutationFn: ({ id, edit }: { id: string; edit: Record<string, unknown> }) => putDraft(id, edit),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['outbox'] }),
  });

  const openItem = items.find((i) => i.id === openItemId) ?? null;

  if (authLoading) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {}, onLogout: () => logout() }}
        eyebrow="Outbox"
        title="Loading…"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  function handleApprove(id: string, exportTarget?: TaskExportTarget, draftEdit?: Record<string, unknown>) {
    // One request: 'sent' for an email/task export/post (approve + deliver, from
    // pending or as a retry from approved), 'approved' for a document.
    const item = items.find((i) => i.id === id);
    if (!item) return;
    transition.mutate({ id, status: approveTransition(item), exportTarget, draftEdit });
  }

  // Some drafts cannot be approved straight from the row: a task export needs a
  // connector chosen, an email needs a recipient, a post needs text and a
  // connection. Those open the detail sheet, where the owner can fix it.
  function handleRowApprove(id: string) {
    const item = items.find((i) => i.id === id);
    const needed = item ? requiredConnection(item) : null;
    if (
      item &&
      (item.tasks ||
        !isDraftSendable(item, initialDraftState(item)) ||
        (needed !== null && !connectedProviders.has(needed)))
    ) {
      setOpenItemId(id);
      return;
    }
    handleApprove(id);
  }

  function handleReject(id: string) {
    transition.mutate({ id, status: 'discarded' });
  }

  return (
    <PageShell
      user={{
        name: user?.name ?? user?.email ?? '',
        email: user?.email ?? '',
        onSettings: () => {},
        onLogout: () => logout(),
      }}
      eyebrow="Outbox"
      title="Outbox"
    >
      <div className="mx-auto max-w-3xl pb-12 lg:max-w-none">
        {error && (
          <p role="alert" className="mb-4 rounded-[var(--r-md)] border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[13px] text-[var(--danger)]">
            {(error as Error).message}{' '}
            <button onClick={() => refetch()} className="underline">
              Retry
            </button>
          </p>
        )}

        {/* A failed send/export (quota, connector, partial push) has to say so.
            The item itself also shows "Failed" with the reason, so this
            banner only covers the request that just happened. */}
        {(transition.error || saveDraft.error) && (
          <p role="alert" className="mb-4 rounded-[var(--r-md)] border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[13px] text-[var(--danger)]">
            {((transition.error ?? saveDraft.error) as Error).message}
          </p>
        )}

        {/* What is waiting for the owner, and for how long (spec 001 FR-017). */}
        {page && page.waiting > 0 && (
          <p role="status" className="mb-3 text-[13px] text-[var(--ink-2)]">
            {page.waiting} draft{page.waiting === 1 ? '' : 's'} waiting for your review
            {page.oldestWaitingAt
              ? ` · the oldest has been waiting ${formatDistanceToNow(new Date(page.oldestWaitingAt))}`
              : ''}
          </p>
        )}

        <OutboxList
          items={items}
          counts={page?.counts ?? NO_COUNTS}
          hasMore={hasNextPage}
          isLoadingMore={isFetchingNextPage}
          onLoadMore={() => void fetchNextPage()}
          filtered={filtersActive}
          filters={<OutboxFilters facets={page?.facets ?? null} filters={filters} onChange={setFilters} />}
          isLoading={isLoading || transition.isPending}
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
            setSelectedIds(new Set());
          }}
          selectedIds={selectedIds}
          onSelectToggle={(id) =>
            setSelectedIds((prev) => {
              const next = new Set(prev);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          onSelectAll={() => setSelectedIds(new Set(items.filter(isOutboxActionable).map((i) => i.id)))}
          onClearAll={() => setSelectedIds(new Set())}
          onOpenItem={(item) => setOpenItemId(item.id)}
          onApprove={handleRowApprove}
          onReject={handleReject}
          // Restore is deliberately unwired: 'discarded' is terminal on the
          // backend, so a rejected item cannot legally return to pending.
        />
      </div>

      <OutboxItemDetail
        key={openItem?.id ?? 'none'}
        item={openItem}
        open={openItem !== null}
        onOpenChange={(open) => {
          if (!open) setOpenItemId(null);
        }}
        onApprove={(id, options) => handleApprove(id, options?.exportTarget, options?.draftEdit)}
        onReject={handleReject}
        onSaveDraft={(id, edit) => saveDraft.mutate({ id, edit })}
        isSaving={saveDraft.isPending}
        taskConnectors={taskConnectors}
        connectedProviders={connectedProviders}
      />
    </PageShell>
  );
}
