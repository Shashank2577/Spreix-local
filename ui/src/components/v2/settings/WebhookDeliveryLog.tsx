'use client';

/**
 * Delivery log for one webhook endpoint (spec 004).
 *
 * Every event Spreix sent to the endpoint, with each attempt (outcome, status
 * code, time, and who resent it by hand), the time of the next automatic retry,
 * and a Redeliver button for deliveries that are no longer being retried.
 *
 * Data: GET /api/webhooks-admin/[id]/deliveries and
 * POST /api/webhooks-admin/[id]/deliveries/[deliveryId]/redeliver (ADMIN+).
 * The log shows event names, ids, times, status codes and error categories. It
 * never has the payload, the signature or the receiver's response, because the
 * API does not return them.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw, RotateCw, AlertCircle } from 'lucide-react';

type DeliveryStatus = 'pending' | 'retrying' | 'delivered' | 'failed' | 'cancelled';
type Filter = 'all' | 'active' | 'delivered' | 'failed' | 'cancelled';

interface Attempt {
  attemptNumber: number;
  startedAt: string;
  durationMs: number | null;
  outcome: string;
  statusCode: number | null;
  manual: boolean;
  actorEmail: string | null;
}

interface DeliveryItem {
  id: string;
  deliveryId: string;
  event: string;
  recordingId: string | null;
  status: DeliveryStatus;
  attemptCount: number;
  maxAttempts: number;
  createdAt: string;
  finishedAt: string | null;
  nextAttemptAt: string | null;
  attempts: Attempt[];
}

interface Page {
  deliveries: DeliveryItem[];
  nextCursor: string | null;
  counts: Record<DeliveryStatus, number>;
  retention: { days: number };
  schedule: { maxAttempts: number; gapsSeconds: number[] };
}

const STATUS_LABEL: Record<DeliveryStatus, string> = {
  pending: 'Pending',
  retrying: 'Retrying',
  delivered: 'Delivered',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

const STATUS_STYLE: Record<DeliveryStatus, string> = {
  pending: 'bg-[var(--surface-2)] text-[var(--ink-2)]',
  retrying: 'bg-[var(--surface-2)] text-[var(--ink-1)]',
  delivered: 'bg-[var(--accent-soft)] text-[var(--accent)]',
  failed: 'bg-[var(--surface-2)] text-[var(--danger)]',
  cancelled: 'bg-[var(--surface-2)] text-[var(--ink-3)]',
};

const OUTCOME_LABEL: Record<string, string> = {
  success: 'Delivered',
  http_error: 'HTTP error',
  timeout: 'Timed out',
  connection_refused: 'Connection refused',
  dns_error: 'DNS lookup failed',
  tls_error: 'TLS error',
  blocked_address: 'Blocked address',
  other: 'Other error',
};

const FILTERS: Array<{ id: Filter; label: string; count: (c: Page['counts']) => number }> = [
  { id: 'all', label: 'All', count: (c) => c.pending + c.retrying + c.delivered + c.failed + c.cancelled },
  { id: 'active', label: 'Retrying', count: (c) => c.pending + c.retrying },
  { id: 'delivered', label: 'Delivered', count: (c) => c.delivered },
  { id: 'failed', label: 'Failed', count: (c) => c.failed },
  { id: 'cancelled', label: 'Cancelled', count: (c) => c.cancelled },
];

function when(iso: string): string {
  return new Date(iso).toLocaleString();
}

interface Props {
  endpointId: string;
  /** A paused endpoint cannot be redelivered to. */
  endpointActive: boolean;
  /** Open on first render (the failure notification links here). */
  defaultOpen?: boolean;
}

export function WebhookDeliveryLog({ endpointId, endpointActive, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<DeliveryItem[]>([]);
  const [meta, setMeta] = useState<Pick<Page, 'counts' | 'retention' | 'schedule'> | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, string>>({});

  const base = `/api/webhooks-admin/${endpointId}/deliveries`;

  const load = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      setError(null);
      try {
        const query = new URLSearchParams({ limit: '25' });
        if (filter !== 'all') query.set('status', filter);
        if (cursor) query.set('cursor', cursor);
        const res = await spreixFetch(`${base}?${query.toString()}`);
        if (!res.ok) throw new Error('Could not load the delivery log');
        const page = (await res.json()) as Page;
        setItems((prev) => (cursor ? [...prev, ...page.deliveries] : page.deliveries));
        setNextCursor(page.nextCursor);
        setMeta({ counts: page.counts, retention: page.retention, schedule: page.schedule });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load the delivery log');
      } finally {
        setLoading(false);
      }
    },
    [base, filter],
  );

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  async function redeliver(row: DeliveryItem) {
    setBusyId(row.id);
    setError(null);
    try {
      const res = await spreixFetch(`${base}/${row.id}/redeliver`, { method: 'POST' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message ?? 'Could not redeliver');
      const outcome = String(body.outcome);
      setResults((prev) => ({
        ...prev,
        [row.id]:
          outcome === 'success'
            ? `Delivered: your endpoint returned ${body.statusCode}.`
            : `Not delivered: ${OUTCOME_LABEL[outcome] ?? outcome}${body.statusCode ? ` (${body.statusCode})` : ''}.`,
      }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not redeliver');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="border-t border-[var(--line)] pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={`delivery-log-${endpointId}`}
        className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-xs font-medium text-[var(--ink-2)] hover:text-[var(--ink-1)]"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        Delivery log
      </button>

      {open && (
        <div id={`delivery-log-${endpointId}`} className="mt-2 space-y-3" data-testid="delivery-log">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter deliveries by status">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={
                  filter === f.id
                    ? 'rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)]'
                    : 'rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-2)] hover:text-[var(--ink-1)]'
                }
              >
                {f.label}
                {meta ? ` ${f.count(meta.counts)}` : ''}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label="Refresh delivery log"
              className="ml-auto rounded-md border border-[var(--line)] p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)] disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 text-xs text-[var(--danger)]" role="alert">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading && items.length === 0 ? (
            <p className="text-xs text-[var(--ink-3)]">Loading…</p>
          ) : items.length === 0 ? (
            <p className="text-xs text-[var(--ink-3)]">No deliveries to show yet.</p>
          ) : (
            <ul className="space-y-2">
              {items.map((row) => {
                const canRedeliver = row.status !== 'pending' && row.status !== 'retrying';
                return (
                  <li
                    key={row.id}
                    data-testid="delivery-row"
                    data-status={row.status}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface-0)] p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-xs text-[var(--ink-1)] break-all">{row.event}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[row.status]}`}
                        data-testid="delivery-status"
                      >
                        {STATUS_LABEL[row.status]}
                      </span>
                      <span className="text-[11px] text-[var(--ink-3)]">
                        Attempt {row.attemptCount} of {row.maxAttempts}
                      </span>
                      <span className="text-[11px] text-[var(--ink-3)]">{when(row.createdAt)}</span>
                    </div>

                    {row.recordingId && (
                      <p className="text-[11px] text-[var(--ink-3)] break-all">Record {row.recordingId}</p>
                    )}
                    {row.nextAttemptAt && (
                      <p className="text-[11px] text-[var(--ink-2)]" data-testid="next-retry">
                        Next retry {when(row.nextAttemptAt)}
                      </p>
                    )}

                    {row.attempts.length > 0 && (
                      <ol className="space-y-0.5" aria-label="Attempts">
                        {row.attempts.map((a) => (
                          <li key={a.attemptNumber} data-testid="delivery-attempt" className="text-[11px] text-[var(--ink-2)] break-words">
                            #{a.attemptNumber} {OUTCOME_LABEL[a.outcome] ?? a.outcome}
                            {a.statusCode ? ` (${a.statusCode})` : ''}, {when(a.startedAt)}
                            {a.manual ? ` — resent by ${a.actorEmail ?? 'an admin'}` : ''}
                          </li>
                        ))}
                      </ol>
                    )}

                    {results[row.id] && <p className="text-[11px] text-[var(--ink-2)]">{results[row.id]}</p>}

                    {canRedeliver && (
                      <button
                        type="button"
                        onClick={() => void redeliver(row)}
                        disabled={busyId === row.id || !endpointActive}
                        title={endpointActive ? undefined : 'Resume the endpoint to redeliver'}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)] disabled:opacity-50"
                      >
                        <RotateCw className="h-3 w-3" />
                        {busyId === row.id ? 'Sending…' : 'Redeliver'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {nextCursor && (
            <button
              type="button"
              onClick={() => void load(nextCursor)}
              disabled={loading}
              className="rounded-md border border-[var(--line)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)] disabled:opacity-50"
            >
              {loading ? 'Loading…' : 'Load more'}
            </button>
          )}

          {meta && (
            <p className="text-[11px] text-[var(--ink-3)]">
              Deliveries are kept for {meta.retention.days} days after they finish. Redelivering uses the
              endpoint&apos;s current URL and signing secret.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
