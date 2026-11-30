'use client';

/**
 * V2 Settings — Billing section (spec 22 §D4).
 *
 * Current plan, usage bars vs limits, PRO/POWER upgrade buttons (hosted
 * checkout via POST /api/billing/checkout) and either the
 * manage-billing portal link (Stripe) or a Cancel plan button (Razorpay, which
 * has no portal). When billing isn't configured the section renders an
 * "unconfigured" state instead of pretending plans exist.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixNavigate } from '@/native/web-links';
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, CreditCard, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { cn } from '@/lib/utils';

type PlanId = 'FREE' | 'PRO' | 'POWER' | 'UNCONFIGURED';
type Currency = 'INR' | 'USD';

const CURRENCY_SYMBOL: Record<Currency, string> = { INR: '₹', USD: '$' };

/**
 * Billing countries offered in the picker. The server derives the currency
 * from the org's billing country (IN → INR, everything else → USD); the
 * browser never chooses it. 'ZZ' is CLDR's "unknown region" for everyone else.
 */
const BILLING_COUNTRIES = ['IN', 'US', 'GB', 'CA', 'AU', 'SG', 'AE', 'DE', 'FR', 'NL', 'IE', 'NZ', 'ZA', 'JP', 'ZZ'] as const;

function countryName(code: string): string {
  if (code === 'ZZ') return 'Another country';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

interface BillingState {
  configured: boolean;
  provider?: 'stripe' | 'razorpay';
  plans: Array<{
    id: 'FREE' | 'PRO' | 'POWER';
    meetingsPerMonth: number | null;
    meetingHours: number | null;
    aiActions: number | null;
    priceUsd: number | null;
    prices?: Record<Currency, number>;
    planConfigured?: Record<Currency, boolean>;
    priceIdConfigured: boolean;
  }>;
  entitlements: {
    plan: PlanId;
    status: string | null;
    currentPeriodEnd: string | null;
    meetingsPerMonth: number | null;
    meetingHoursLimit: number | null;
    aiActionsLimit: number | null;
    usage: {
      periodKey: string;
      meetingSeconds: number;
      aiActions: number;
      meetings: number;
    };
  };
  canManage: boolean;
  portalAvailable: boolean;
  canCancel?: boolean;
  /** Declared by an owner/admin; decides the currency server-side. */
  billingCountry?: string | null;
  /** Server-derived checkout currency; null until a billing country is set. */
  currency?: Currency | null;
  /** true while an active subscription pins the currency. */
  currencyLocked?: boolean;
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit === null ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const over = limit !== null && used >= limit;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-xs font-medium text-[var(--ink-2)]">{label}</span>
        <span className="text-xs tabular-nums text-[var(--ink-3)]">
          {limit === null ? `${used.toLocaleString()} · unlimited` : `${used.toLocaleString()} / ${limit.toLocaleString()}`}
        </span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]"
        role="progressbar"
        aria-valuenow={limit === null ? undefined : used}
        aria-valuemin={0}
        aria-valuemax={limit ?? undefined}
        aria-label={label}
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width]',
            over ? 'bg-[var(--danger)]' : 'bg-[var(--accent)]'
          )}
          style={{ width: limit === null ? '100%' : `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function BillingSection() {
  const [state, setState] = useState<BillingState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'PRO' | 'POWER' | 'portal' | 'cancel' | 'country' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const currency: Currency | null = state?.currency ?? null;

  const fetchState = useCallback(async () => {
    setError(null);
    try {
      const res = await spreixFetch('/api/billing/state');
      if (!res.ok) throw new Error('Failed to load billing state');
      setState((await res.json()) as BillingState);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    }
  }, []);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  async function setBillingCountry(country: string) {
    setBusy('country');
    setError(null);
    try {
      const res = await spreixFetch('/api/billing/country', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ country }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Could not set the billing country');
      await fetchState();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setBusy(null);
    }
  }

  async function startCheckout(plan: 'PRO' | 'POWER') {
    setBusy(plan);
    setError(null);
    try {
      const res = await spreixFetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The server decides the currency; sending the one shown makes it
        // refuse (409) rather than charge in a currency the user never saw.
        body: JSON.stringify({ plan, ...(currency ? { currency } : {}) }),
      });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || 'Checkout failed');
      spreixNavigate(body.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
      setBusy(null);
    }
  }

  async function openPortal() {
    setBusy('portal');
    setError(null);
    try {
      const res = await spreixFetch('/api/billing/portal', { method: 'POST' });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || 'Portal failed');
      spreixNavigate(body.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
      setBusy(null);
    }
  }

  async function cancelPlan() {
    if (!window.confirm('Cancel your plan? You keep paid features until the end of the current billing period.')) return;
    setBusy('cancel');
    setError(null);
    setNotice(null);
    try {
      const res = await spreixFetch('/api/billing/cancel', { method: 'POST' });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) throw new Error(body.error || 'Cancellation failed');
      setNotice('Your plan will cancel at the end of the current billing period.');
      await fetchState();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="billing-heading" className="max-w-3xl">
      <h2
        id="billing-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        Billing
      </h2>
      <p className="text-sm text-[var(--ink-3)] mb-5">
        Plans, usage, and invoices.
      </p>

      {error && (
        <div className="mb-4 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-4">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
            <AlertCircle className="h-4 w-4" />
            {error}
          </div>
        </div>
      )}

      {!state ? (
        <p className="text-sm text-[var(--ink-3)]">Loading…</p>
      ) : !state.configured ? (
        <div className="max-w-lg">
          <div className="flex items-start gap-3 rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-1)] p-5">
            <span
              aria-hidden
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[var(--ink-1)]">
                Billing is not configured
              </p>
              <p className="mt-1 text-xs text-[var(--ink-3)]">
                This deployment has no payment provider keys set, so every workspace runs
                unlimited. Plan management appears here once billing is enabled.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Current plan + usage */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-1)] p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"
                >
                  <CreditCard className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[var(--ink-1)]">
                    {state.entitlements.plan === 'FREE' ? 'Free' : state.entitlements.plan} plan
                  </p>
                  <p className="text-xs text-[var(--ink-3)]">
                    Billing period {state.entitlements.usage.periodKey}
                    {state.entitlements.currentPeriodEnd &&
                      ` · renews ${new Date(state.entitlements.currentPeriodEnd).toLocaleDateString()}`}
                  </p>
                </div>
              </div>
              {state.canCancel && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={cancelPlan}
                  disabled={!state.canManage || busy !== null}
                >
                  {busy === 'cancel' ? 'Cancelling…' : 'Cancel plan'}
                </Button>
              )}
              {state.portalAvailable && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openPortal}
                  disabled={!state.canManage || busy !== null}
                >
                  Manage billing
                </Button>
              )}
            </div>
            <div className="space-y-3">
              {state.entitlements.plan === 'FREE' ? (
                <UsageBar
                  label="Meetings this month"
                  used={state.entitlements.usage.meetings}
                  limit={state.entitlements.meetingsPerMonth}
                />
              ) : (
                <UsageBar
                  label="Meeting hours this month"
                  used={Math.round((state.entitlements.usage.meetingSeconds / 3600) * 10) / 10}
                  limit={state.entitlements.meetingHoursLimit}
                />
              )}
              <UsageBar
                label="AI actions this month"
                used={state.entitlements.usage.aiActions}
                limit={state.entitlements.aiActionsLimit}
              />
            </div>
            {notice && <p className="mt-3 text-xs text-[var(--ink-2)]">{notice}</p>}
            {!state.canManage && (
              <p className="mt-3 text-xs text-[var(--ink-4)]">
                Read-only — owner or admin access is required to change the plan.
              </p>
            )}
          </div>

          {/* Billing country — decides the currency server-side */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <label htmlFor="billing-country" className="text-xs text-[var(--ink-3)]">
              Billing country
            </label>
            <select
              id="billing-country"
              className="rounded-md border border-[var(--line)] bg-[var(--surface-1)] px-2 py-1 text-xs text-[var(--ink-1)]"
              value={state.billingCountry ?? ''}
              disabled={!state.canManage || state.currencyLocked || busy !== null}
              onChange={(e) => e.target.value && setBillingCountry(e.target.value)}
            >
              <option value="" disabled>
                Choose…
              </option>
              {BILLING_COUNTRIES.map((code) => (
                <option key={code} value={code}>
                  {countryName(code)}
                </option>
              ))}
            </select>
            <span className="text-xs text-[var(--ink-3)]">
              {currency
                ? `Prices in ${currency}${state.currencyLocked ? ' (set by your current plan)' : ''}`
                : 'Choose a billing country to see prices'}
            </span>
          </div>

          {/* Upgrade cards */}
          <div className="grid gap-3 sm:grid-cols-2">
            {state.plans
              .filter((p): p is BillingState['plans'][number] & { id: 'PRO' | 'POWER' } => p.id !== 'FREE')
              .map((plan) => {
                const isCurrent = state.entitlements.plan === plan.id;
                const isBusy = busy === plan.id;
                const price = currency ? (plan.prices?.[currency] ?? plan.priceUsd) : null;
                const currencyConfigured = currency
                  ? (plan.planConfigured?.[currency] ?? plan.priceIdConfigured)
                  : false;
                const symbol = currency && plan.prices ? CURRENCY_SYMBOL[currency] : '$';
                return (
                  <div
                    key={plan.id}
                    className={cn(
                      'rounded-xl border bg-[var(--surface-1)] p-5',
                      isCurrent ? 'border-[var(--accent)]' : 'border-[var(--line)]'
                    )}
                  >
                    <div className="mb-1 flex items-baseline justify-between">
                      <p className="text-sm font-semibold text-[var(--ink-1)]">{plan.id}</p>
                      <p className="text-sm text-[var(--ink-2)]">
                        {price === null ? (
                          '—'
                        ) : (
                          <>
                            {symbol}
                            {price?.toLocaleString()}
                            <span className="text-xs text-[var(--ink-4)]">/mo</span>
                          </>
                        )}
                      </p>
                    </div>
                    <p className="mb-4 text-xs text-[var(--ink-3)]">
                      {plan.meetingHours} meeting-hours · {plan.aiActions?.toLocaleString()} AI actions / month
                    </p>
                    {isCurrent ? (
                      <Button variant="secondary" size="sm" disabled className="w-full">
                        <Check className="h-3 w-3" />
                        Current plan
                      </Button>
                    ) : (
                      <Button
                        variant="accent"
                        size="sm"
                        className="w-full"
                        onClick={() => startCheckout(plan.id)}
                        disabled={
                          !state.canManage ||
                          busy !== null ||
                          !currencyConfigured
                        }
                      >
                        {isBusy ? 'Redirecting…' : `Upgrade to ${plan.id}`}
                      </Button>
                    )}
                    {currency && !currencyConfigured && !isCurrent && (
                      <p className="mt-2 text-[11px] text-[var(--ink-4)]">
                        {currency} pricing for this plan isn&apos;t configured.
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </section>
  );
}
