'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { Label } from '@/components/ui/v2/label';

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface OrgApiKey extends ApiKey {
  user: { id: string; name: string | null; email: string };
}

interface ApiKeysResponse {
  keys: ApiKey[];
  orgKeys: OrgApiKey[];
  canManageOrgKeys: boolean;
}

const EXPIRY_OPTIONS: Array<{ label: string; days: number | null }> = [
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '1 year', days: 365 },
  { label: 'Never', days: null },
];

interface CreateKeyResponse {
  key: ApiKey & { plaintext: string };
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleDateString();
}

function keyMeta(k: ApiKey): string {
  const access = Array.isArray(k.permissions) && k.permissions.includes('write') ? 'Read & write' : 'Read-only';
  const expiry = k.expiresAt ? `Expires ${formatDate(k.expiresAt)}` : 'No expiry';
  return `${access} · Created ${formatDate(k.createdAt)} · Last used ${formatDate(k.lastUsedAt)} · ${expiry}`;
}

export function ApiSection() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number | null>(90);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<CreateKeyResponse['key'] | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery<ApiKeysResponse>({
    queryKey: ['apiKeys'],
    queryFn: async () => {
      const res = await spreixFetch('/api/apikeys');
      if (!res.ok) throw new Error('Failed to load API keys');
      return res.json();
    },
    staleTime: 60_000,
  });

  const keys = data?.keys ?? [];
  const orgKeys = data?.orgKeys ?? [];

  async function handleCreate() {
    setCreating(true);
    setError(null);
    setCopied(false);
    try {
      const res = await spreixFetch('/api/apikeys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || 'API key', expiresInDays }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error?.message ?? 'Failed to create API key');
      }
      const { key } = (await res.json()) as CreateKeyResponse;
      setNewKey(key);
      setName('');
      await queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create API key');
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    if (!confirm('Revoke this API key? This cannot be undone.')) return;
    setRevokingId(id);
    setError(null);
    try {
      const res = await spreixFetch(`/api/apikeys/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error?.message ?? 'Failed to revoke key');
      }
      await queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to revoke key');
    } finally {
      setRevokingId(null);
    }
  }

  async function handleCopy() {
    if (!newKey) return;
    try {
      await navigator.clipboard.writeText(newKey.plaintext);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy to clipboard');
    }
  }

  return (
    <section aria-labelledby="api-heading">
      <h2
        id="api-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        API
      </h2>
      <p className="text-sm text-[var(--ink-3)] mb-5">
        Use API keys to access the Spreix API from your own applications.
      </p>

      <div className="max-w-lg space-y-5">
        {/* Newly-created plaintext key — shown once */}
        {newKey && (
          <div className="border border-[var(--accent)] bg-[var(--accent-soft)] rounded-xl p-4 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              Your new API key
            </p>
            <p className="text-xs text-[var(--ink-2)]">
              This key is shown only once. Copy and store it securely — you will
              not be able to view it again.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-md bg-[var(--surface-0)] border border-[var(--line)] px-2 py-1.5 text-[12px] font-mono text-[var(--ink-1)]">
                {newKey.plaintext}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopy}
                className="shrink-0 gap-1.5"
              >
                <Copy className="h-3 w-3" />
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <button
              type="button"
              className="text-xs text-[var(--ink-3)] underline hover:text-[var(--ink-1)]"
              onClick={() => setNewKey(null)}
            >
              I have saved my key — dismiss
            </button>
          </div>
        )}

        {/* Create form */}
        <div className="bg-[var(--surface-1)] border border-[var(--line)] rounded-xl p-5 space-y-3">
          <Label htmlFor="api-key-name">Create a new API key</Label>
          <div className="flex gap-2">
            <Input
              id="api-key-name"
              placeholder="e.g. Production server"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={creating}
            />
            <Button
              variant="accent"
              size="sm"
              onClick={handleCreate}
              disabled={creating}
            >
              {creating ? 'Generating…' : 'Generate'}
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="api-key-expiry" className="text-xs text-[var(--ink-3)]">
              Expires after
            </Label>
            <select
              id="api-key-expiry"
              value={expiresInDays === null ? 'never' : String(expiresInDays)}
              onChange={(e) => setExpiresInDays(e.target.value === 'never' ? null : Number(e.target.value))}
              disabled={creating}
              className="rounded-md border border-[var(--line)] bg-[var(--surface-0)] px-2 py-1 text-xs text-[var(--ink-1)]"
            >
              {EXPIRY_OPTIONS.map((o) => (
                <option key={o.label} value={o.days === null ? 'never' : String(o.days)}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p className="text-xs text-[var(--danger)]">{error}</p>
        )}

        {/* Existing keys */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
            Active keys
          </p>
          {isLoading ? (
            <p className="text-sm text-[var(--ink-3)]">Loading…</p>
          ) : keys.length === 0 ? (
            <p className="text-sm text-[var(--ink-3)]">No API keys yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-1)]">
              {keys.map((k) => (
                <li key={k.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[var(--ink-1)] truncate">
                      {k.name}
                    </p>
                    <p className="text-[11px] text-[var(--ink-3)] font-mono">
                      {k.keyPrefix}…
                    </p>
                    <p className="text-[11px] text-[var(--ink-3)] mt-0.5">{keyMeta(k)}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={revokingId === k.id}
                    onClick={() => handleRevoke(k.id)}
                    className="shrink-0 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950 gap-1"
                  >
                    <Trash2 className="h-3 w-3" />
                    {revokingId === k.id ? 'Revoking…' : 'Revoke'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {data?.canManageOrgKeys && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              All keys in your organization
            </p>
            <p className="text-xs text-[var(--ink-3)]">
              As an admin you can revoke any member&apos;s key — for example when someone leaves.
            </p>
            {orgKeys.length === 0 ? (
              <p className="text-sm text-[var(--ink-3)]">No active keys in your organization.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-1)]">
                {orgKeys.map((k) => (
                  <li key={k.id} className="flex items-center gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[var(--ink-1)] truncate">
                        {k.name}
                        <span className="font-normal text-[var(--ink-3)]"> · {k.user.name || k.user.email}</span>
                      </p>
                      <p className="text-[11px] text-[var(--ink-3)] font-mono">{k.keyPrefix}…</p>
                      <p className="text-[11px] text-[var(--ink-3)] mt-0.5">{keyMeta(k)}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={revokingId === k.id}
                      onClick={() => handleRevoke(k.id)}
                      className="shrink-0 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950 gap-1"
                    >
                      <Trash2 className="h-3 w-3" />
                      {revokingId === k.id ? 'Revoking…' : 'Revoke'}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <p className="text-xs text-[var(--ink-3)]">
          Keep your key secret. Do not expose it in client-side code.
        </p>
      </div>
    </section>
  );
}
