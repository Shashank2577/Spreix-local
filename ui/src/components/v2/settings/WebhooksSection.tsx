'use client';

/**
 * V2 Settings — Webhooks & REST API section (roadmap 40 · J2 + J3).
 *
 * Org admins register HTTPS endpoints that receive signed event deliveries,
 * and the same panel carries the /api/v1 reference so a developer setting up
 * webhooks does not have to go looking for the endpoint list.
 *
 * Data: GET/POST /api/webhooks-admin, PATCH/DELETE /api/webhooks-admin/[id],
 * GET /api/webhooks-admin/[id]/secret, POST /api/webhooks-admin/[id]/test, and
 * the per-endpoint delivery log (WebhookDeliveryLog).
 * All of them are ADMIN+; a non-admin sees the access notice instead.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useCallback, useEffect, useState } from 'react';
import {
  Webhook,
  Plus,
  Trash2,
  AlertCircle,
  Eye,
  EyeOff,
  Copy,
  Send,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_LABELS,
  WEBHOOK_EVENT_DESCRIPTIONS,
  type WebhookEvent,
} from '@/lib/webhooks/events';
import { WEBHOOK_RETRY_NOTE } from '@/lib/webhooks/docs';
import { RestApiReference } from './RestApiReference';
import { WebhookDeliveryLog } from './WebhookDeliveryLog';

interface Endpoint {
  id: string;
  url: string;
  secretMasked: string;
  events: string[];
  active: boolean;
  createdAt: string;
}

interface TestResult {
  delivered: boolean;
  status: number | null;
  error: string | null;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString();
}

export function WebhooksSection({ focusEndpointId = null }: { focusEndpointId?: string | null } = {}) {
  const [endpoints, setEndpoints] = useState<Endpoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [newUrl, setNewUrl] = useState('');
  const [newEvents, setNewEvents] = useState<WebhookEvent[]>([...WEBHOOK_EVENTS]);
  const [creating, setCreating] = useState(false);

  // The plaintext secret shown once immediately after creation.
  const [freshSecret, setFreshSecret] = useState<{ id: string; secret: string } | null>(null);
  // Secrets revealed on demand, keyed by endpoint id.
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await spreixFetch('/api/webhooks-admin');
      if (res.status === 403) {
        setForbidden(true);
        setEndpoints([]);
        return;
      }
      if (!res.ok) throw new Error('Failed to load webhook endpoints');
      const data = (await res.json()) as { endpoints: Endpoint[] };
      setEndpoints(data.endpoints);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
      setEndpoints([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function toggleNewEvent(event: WebhookEvent) {
    setNewEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event],
    );
  }

  async function createEndpoint() {
    const url = newUrl.trim();
    if (!url || newEvents.length === 0 || creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await spreixFetch('/api/webhooks-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, events: newEvents }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error?.message ?? body?.error ?? 'Failed to create endpoint');
      }
      const created = body.endpoint as Endpoint & { secret: string };
      setFreshSecret({ id: created.id, secret: created.secret });
      setNewUrl('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create endpoint');
    } finally {
      setCreating(false);
    }
  }

  async function setActive(id: string, active: boolean) {
    setBusyId(id);
    setError(null);
    try {
      const res = await spreixFetch(`/api/webhooks-admin/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      });
      if (!res.ok) throw new Error('Failed to update endpoint');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update endpoint');
    } finally {
      setBusyId(null);
    }
  }

  async function removeEndpoint(id: string) {
    if (!confirm('Delete this endpoint? Events will stop being delivered to it.')) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await spreixFetch(`/api/webhooks-admin/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete endpoint');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete endpoint');
    } finally {
      setBusyId(null);
    }
  }

  async function toggleReveal(id: string) {
    if (revealed[id]) {
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }
    setBusyId(id);
    try {
      const res = await spreixFetch(`/api/webhooks-admin/${id}/secret`);
      if (!res.ok) throw new Error('Failed to reveal secret');
      const { secret } = (await res.json()) as { secret: string };
      setRevealed((prev) => ({ ...prev, [id]: secret }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reveal secret');
    } finally {
      setBusyId(null);
    }
  }

  async function sendTest(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await spreixFetch(`/api/webhooks-admin/${id}/test`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to send test event');
      const result = (await res.json()) as TestResult;
      setTestResults((prev) => ({ ...prev, [id]: result }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send test event');
    } finally {
      setBusyId(null);
    }
  }

  async function copySecret(id: string, secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Could not copy to clipboard');
    }
  }

  return (
    <section aria-labelledby="webhooks-heading" className="space-y-8">
      <div>
        <h2
          id="webhooks-heading"
          className="text-base font-semibold text-[var(--ink-1)] mb-1 flex items-center gap-2"
        >
          <Webhook className="h-4 w-4" />
          Webhooks
        </h2>
        <p className="text-sm text-[var(--ink-3)]">
          Receive a signed HTTPS request whenever something happens in your
          workspace. Every delivery is signed with HMAC-SHA256. A delivery that
          your endpoint does not accept with a 2xx is retried.
        </p>
        <p className="mt-1.5 text-sm text-[var(--ink-3)]" data-testid="webhook-retry-note">
          {WEBHOOK_RETRY_NOTE}
        </p>
      </div>

      {forbidden ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface-1)] p-4">
          <AlertCircle className="h-4 w-4 shrink-0 text-[var(--ink-3)] mt-0.5" />
          <p className="text-sm text-[var(--ink-2)]">
            Only organization admins can manage webhook endpoints. Ask an admin
            or owner if you need one added.
          </p>
        </div>
      ) : (
        <>
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[var(--danger)] bg-[var(--surface-1)] p-3">
              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--danger)] mt-0.5" />
              <p className="text-sm text-[var(--danger)]">{error}</p>
            </div>
          )}

          {/* Newly-created secret — shown prominently, once */}
          {freshSecret && (
            <div className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                Signing secret
              </p>
              <p className="text-xs text-[var(--ink-2)]">
                Store this in your receiver&apos;s environment. You can look it
                up again below, but treat it like a password.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate rounded-md border border-[var(--line)] bg-[var(--surface-0)] px-2 py-1.5 font-mono text-[12px] text-[var(--ink-1)]">
                  {freshSecret.secret}
                </code>
                <button
                  type="button"
                  onClick={() => copySecret(freshSecret.id, freshSecret.secret)}
                  className="shrink-0 rounded-md border border-[var(--line)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                >
                  {copiedId === freshSecret.id ? 'Copied' : 'Copy'}
                </button>
              </div>
              <button
                type="button"
                className="text-xs text-[var(--ink-3)] underline hover:text-[var(--ink-1)]"
                onClick={() => setFreshSecret(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Add endpoint */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-1)] p-5 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="webhook-url"
                className="text-sm font-medium text-[var(--ink-1)]"
              >
                Endpoint URL
              </label>
              <input
                id="webhook-url"
                type="url"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://example.com/hooks/spreix"
                disabled={creating}
                className="w-full rounded-md border border-[var(--line)] bg-[var(--surface-0)] px-3 py-2 text-sm text-[var(--ink-1)] placeholder:text-[var(--ink-3)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              <p className="text-xs text-[var(--ink-3)]">
                Must be https. Private and loopback addresses are rejected.
              </p>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-[var(--ink-1)] mb-1.5">
                Events
              </legend>
              {WEBHOOK_EVENTS.map((event) => (
                <label
                  key={event}
                  className="flex items-start gap-2.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={newEvents.includes(event)}
                    onChange={() => toggleNewEvent(event)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
                  />
                  <span className="min-w-0">
                    <span className="block font-mono text-xs text-[var(--ink-1)]">
                      {event}
                    </span>
                    <span className="block text-xs text-[var(--ink-3)]">
                      {WEBHOOK_EVENT_DESCRIPTIONS[event]}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>

            <button
              type="button"
              onClick={createEndpoint}
              disabled={creating || !newUrl.trim() || newEvents.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {creating ? 'Adding…' : 'Add endpoint'}
            </button>
          </div>

          {/* Existing endpoints */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              Endpoints
            </p>
            {endpoints === null ? (
              <p className="text-sm text-[var(--ink-3)]">Loading…</p>
            ) : endpoints.length === 0 ? (
              <p className="text-sm text-[var(--ink-3)]">
                No endpoints yet. Add one above to start receiving events.
              </p>
            ) : (
              <ul className="space-y-2">
                {endpoints.map((endpoint) => {
                  const test = testResults[endpoint.id];
                  const secret = revealed[endpoint.id];
                  return (
                    <li
                      key={endpoint.id}
                      className="rounded-xl border border-[var(--line)] bg-[var(--surface-1)] p-4 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-mono text-sm text-[var(--ink-1)]">
                            {endpoint.url}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">
                            Added {formatDate(endpoint.createdAt)}
                          </p>
                        </div>
                        <span
                          className={
                            endpoint.active
                              ? 'shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]'
                              : 'shrink-0 rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-3)]'
                          }
                        >
                          {endpoint.active ? 'Active' : 'Paused'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {endpoint.events.map((event) => (
                          <span
                            key={event}
                            className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-2)]"
                          >
                            {WEBHOOK_EVENT_LABELS[event as WebhookEvent] ?? event}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <code className="min-w-0 flex-1 truncate rounded-md border border-[var(--line)] bg-[var(--surface-0)] px-2 py-1.5 font-mono text-[11px] text-[var(--ink-2)]">
                          {secret ?? endpoint.secretMasked}
                        </code>
                        <button
                          type="button"
                          onClick={() => toggleReveal(endpoint.id)}
                          disabled={busyId === endpoint.id}
                          aria-label={secret ? 'Hide signing secret' : 'Reveal signing secret'}
                          className="shrink-0 rounded-md border border-[var(--line)] p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)] disabled:opacity-50"
                        >
                          {secret ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {secret && (
                          <button
                            type="button"
                            onClick={() => copySecret(endpoint.id, secret)}
                            aria-label="Copy signing secret"
                            className="shrink-0 rounded-md border border-[var(--line)] p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {test && (
                        <div
                          className={
                            test.delivered
                              ? 'flex items-start gap-2 text-xs text-[var(--accent)]'
                              : 'flex items-start gap-2 text-xs text-[var(--danger)]'
                          }
                        >
                          {test.delivered ? (
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="min-w-0 break-words">
                            {test.delivered
                              ? `Test delivered — endpoint returned ${test.status}.`
                              : `Test failed — ${test.error ?? 'no response'}`}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
                        <button
                          type="button"
                          onClick={() => sendTest(endpoint.id)}
                          disabled={busyId === endpoint.id}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)] disabled:opacity-50"
                        >
                          <Send className="h-3 w-3" />
                          Send test event
                        </button>
                        <button
                          type="button"
                          onClick={() => setActive(endpoint.id, !endpoint.active)}
                          disabled={busyId === endpoint.id}
                          className="rounded-md border border-[var(--line)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)] disabled:opacity-50"
                        >
                          {endpoint.active ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeEndpoint(endpoint.id)}
                          disabled={busyId === endpoint.id}
                          className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--surface-2)] disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </div>

                      <WebhookDeliveryLog
                        endpointId={endpoint.id}
                        endpointActive={endpoint.active}
                        defaultOpen={focusEndpointId === endpoint.id}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      <RestApiReference />
    </section>
  );
}
