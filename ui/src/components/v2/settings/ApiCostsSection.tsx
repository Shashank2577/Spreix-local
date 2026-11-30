'use client';

/**
 * V2 Settings — API costs section.
 *
 * Ports V1 /dashboard/settings/api-costs onto v2 tokens: Gemini usage and
 * cost summary, per-model breakdown, current pricing, and a recent-calls
 * table. Fetches GET /api/admin/usage (admin-only — non-admins see the
 * 403 notice instead of V1's dead-end error screen).
 *
 * V1's DailyCostChart / OperationCostChart recharts components are not
 * ported — the numeric tables carry the same information; charts can be
 * added when the v2 chart set exists.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { cn } from '@/lib/utils';

type DateRange = '7d' | '30d' | 'all';

interface UsageData {
  summary: {
    totalCalls: number;
    totalTokens: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCostUSD: number;
    avgCostPerCall: number;
    avgTokensPerCall: number;
    totalDurationMs: number;
  };
  byModel: Array<{
    model: string;
    modelName: string;
    calls: number;
    tokens: number;
    costUSD: number;
  }>;
  pricing: Record<string, { inputPer1M: number; outputPer1M: number; name: string }>;
  pricingUrl: string;
  recentLogs: Array<{
    id: string;
    model: string;
    operation: string;
    stepName?: string;
    tokens: number;
    costUSD: number;
    durationMs: number;
    success: boolean;
    createdAt: string;
  }>;
}

function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return String(tokens);
}

function formatCost(usd: number): string {
  if (usd < 0.01) return `$${usd.toFixed(6)}`;
  if (usd < 1) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}m`;
}

export function ApiCostsSection() {
  const [data, setData] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateRange>('30d');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const params = new URLSearchParams();
      if (dateRange !== 'all') {
        const days = dateRange === '7d' ? 7 : 30;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - days);
        params.set('startDate', startDate.toISOString());
      }
      const res = await spreixFetch(`/api/admin/usage?${params.toString()}`);
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      if (!res.ok) throw new Error('Failed to fetch usage data');
      setData((await res.json()) as UsageData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, [dateRange]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <section aria-labelledby="api-costs-heading" className="max-w-3xl">
      <h2
        id="api-costs-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        API Usage & Costs
      </h2>
      <div className="flex items-start justify-between gap-3 mb-5">
        <p className="text-sm text-[var(--ink-3)]">
          Gemini API usage and cost across all operations.
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as DateRange)}
            className="rounded-md border border-[var(--line)] bg-[var(--surface-1)] px-2 py-1.5 text-xs text-[var(--ink-1)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            aria-label="Date range"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="all">All time</option>
          </select>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchData}
            disabled={loading}
            aria-label="Refresh"
          >
            <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {forbidden ? (
        <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-1)] px-4 py-10 text-center">
          <AlertCircle className="mx-auto h-6 w-6 text-[var(--ink-3)]" />
          <p className="mt-2 text-sm text-[var(--ink-2)]">
            Admin access required
          </p>
          <p className="mt-1 text-xs text-[var(--ink-3)]">
            Usage and cost tracking is visible to workspace admins only.
          </p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-4">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
            <AlertCircle className="h-4 w-4" />
            Failed to load usage data
          </div>
          <p className="mt-1 text-xs text-[var(--ink-2)]">{error}</p>
          <Button variant="outline" size="sm" onClick={fetchData} className="mt-3">
            Retry
          </Button>
        </div>
      ) : !data ? (
        <p className="text-sm text-[var(--ink-3)]">Loading…</p>
      ) : (
        <div className="space-y-6">
          {/* Summary tiles */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: 'Total cost', value: formatCost(data.summary.totalCostUSD), sub: `Avg ${formatCost(data.summary.avgCostPerCall)}/call` },
              { label: 'API calls', value: data.summary.totalCalls.toLocaleString(), sub: `${data.byModel.length} model${data.byModel.length !== 1 ? 's' : ''}` },
              { label: 'Tokens', value: formatTokens(data.summary.totalTokens), sub: `In ${formatTokens(data.summary.totalInputTokens)} · Out ${formatTokens(data.summary.totalOutputTokens)}` },
              { label: 'API time', value: formatDuration(data.summary.totalDurationMs), sub: `Avg ${formatTokens(data.summary.avgTokensPerCall)} tok/call` },
            ].map(({ label, value, sub }) => (
              <div
                key={label}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface-1)] p-4"
              >
                <p className="text-[11px] uppercase tracking-wider text-[var(--ink-3)]">{label}</p>
                <p className="mt-1 text-xl font-semibold text-[var(--ink-1)] tabular-nums">{value}</p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-4)]">{sub}</p>
              </div>
            ))}
          </div>

          {/* Usage by model */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              Usage by model
            </p>
            <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-1)]">
              {data.byModel.length === 0 && (
                <li className="p-4 text-sm text-[var(--ink-3)]">No usage data yet</li>
              )}
              {data.byModel.map((m) => (
                <li key={m.model} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--ink-1)]">{m.modelName}</p>
                    <p className="text-[11px] text-[var(--ink-3)]">
                      {m.calls.toLocaleString()} calls · {formatTokens(m.tokens)} tokens
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold text-[var(--ink-1)] tabular-nums">{formatCost(m.costUSD)}</p>
                    <p className="text-[11px] text-[var(--ink-3)]">
                      {data.summary.totalCostUSD > 0
                        ? `${((m.costUSD / data.summary.totalCostUSD) * 100).toFixed(1)}%`
                        : '0%'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Current pricing */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              Current pricing
              <span className="ml-2 font-normal normal-case tracking-normal text-[var(--ink-4)]">
                per 1M tokens
              </span>
            </p>
            <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-1)]">
              {Object.entries(data.pricing).map(([model, pricing]) => (
                <li key={model} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--ink-1)]">{pricing.name}</p>
                    <p className="truncate font-v2-mono text-[11px] text-[var(--ink-4)]">{model}</p>
                  </div>
                  <p className="shrink-0 text-right text-[12px] tabular-nums">
                    <span className="text-[var(--positive)]">In ${(pricing.inputPer1M / 100).toFixed(2)}</span>
                    {' · '}
                    <span className="text-[var(--warn)]">Out ${(pricing.outputPer1M / 100).toFixed(2)}</span>
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-[var(--ink-4)]">
              Based on{' '}
              <a
                href={data.pricingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[var(--ink-2)]"
              >
                Google&apos;s official pricing
              </a>
              . Actual charges may vary slightly.
            </p>
          </div>

          {/* Recent calls */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              Recent API calls
              <span className="ml-2 font-normal normal-case tracking-normal text-[var(--ink-4)]">
                last {data.recentLogs.length}
              </span>
            </p>
            <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface-1)]">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-left text-[11px] uppercase tracking-wider text-[var(--ink-3)]">
                    <th className="px-3 py-2 font-semibold">Time</th>
                    <th className="px-3 py-2 font-semibold">Operation</th>
                    <th className="px-3 py-2 font-semibold">Model</th>
                    <th className="px-3 py-2 text-right font-semibold">Tokens</th>
                    <th className="px-3 py-2 text-right font-semibold">Cost</th>
                    <th className="px-3 py-2 text-right font-semibold">Duration</th>
                    <th className="px-3 py-2 text-center font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {data.recentLogs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-[var(--ink-3)]">
                        No API calls logged yet
                      </td>
                    </tr>
                  )}
                  {data.recentLogs.map((log) => (
                    <tr key={log.id} className="text-[var(--ink-2)]">
                      <td className="whitespace-nowrap px-3 py-2">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-3 py-2">
                        <span className="capitalize">{log.operation.replace(/_/g, ' ')}</span>
                        {log.stepName && (
                          <span className="ml-1 text-[11px] text-[var(--ink-4)]">({log.stepName})</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-v2-mono text-[11px]">{log.model}</td>
                      <td className="px-3 py-2 text-right font-v2-mono tabular-nums">{formatTokens(log.tokens)}</td>
                      <td className="px-3 py-2 text-right font-v2-mono tabular-nums">{formatCost(log.costUSD)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-[var(--ink-3)]">
                        {formatDuration(log.durationMs)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {log.success ? (
                          <span className="rounded-full bg-[var(--positive-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--positive)]">
                            OK
                          </span>
                        ) : (
                          <span className="rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--danger)]">
                            Failed
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
