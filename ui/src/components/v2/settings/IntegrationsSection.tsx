'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixNavigate, spreixWebOrigin } from '@/native/web-links';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/v2/button';
import type { IntegrationId, IntegrationStatus } from './types';

/* ── API response shape (from GET /api/connections) ────────────────────── */

interface ApiProvider {
  id: string;
  name: string;
  isConnected: boolean;
  connection?: {
    id: string;
    provider: string;
    providerAccountName: string | null;
    settings?: Record<string, unknown> | null;
  } | null;
}

interface ConnectionsApiResponse {
  providers: ApiProvider[];
  connections: { id: string; provider: string; providerAccountName: string | null }[];
}

/* ── Static metadata for known integration IDs ─────────────────────────── */

const INTEGRATION_META: Record<string, { color: string; initial: string; name: string }> = {
  google_calendar: { color: '#4285F4', initial: 'G', name: 'Google Calendar' },
  slack:           { color: '#4A154B', initial: 'S', name: 'Slack' },
  linear:          { color: '#5E6AD2', initial: 'L', name: 'Linear' },
  notion:          { color: '#191919', initial: 'N', name: 'Notion' },
  microsoft_teams: { color: '#6264A7', initial: 'T', name: 'Microsoft Teams' },
  zoom:            { color: '#2D8CFF', initial: 'Z', name: 'Zoom' },
  github:          { color: '#24292E', initial: 'G', name: 'GitHub' },
  jira:            { color: '#0052CC', initial: 'J', name: 'Jira' },
  todoist:         { color: '#DB4035', initial: 'T', name: 'Todoist' },
};

// Fallback list shown when the API has not yet returned.
const FALLBACK_INTEGRATIONS: IntegrationStatus[] = [
  { id: 'google_calendar', name: 'Google Calendar', color: '#4285F4', initial: 'G', connected: false },
  { id: 'slack',           name: 'Slack',           color: '#4A154B', initial: 'S', connected: false },
  { id: 'linear',          name: 'Linear',          color: '#5E6AD2', initial: 'L', connected: false },
  { id: 'notion',          name: 'Notion',          color: '#191919', initial: 'N', connected: false },
  { id: 'microsoft_teams', name: 'Microsoft Teams', color: '#6264A7', initial: 'T', connected: false },
  { id: 'zoom',            name: 'Zoom',            color: '#2D8CFF', initial: 'Z', connected: false },
];

function StatusBadge({ connected }: { connected: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full',
        connected
          ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#14532D] dark:text-[#86EFAC]'
          : 'bg-[var(--surface-2)] text-[var(--ink-2)]',
      )}
    >
      {connected ? 'Connected' : 'Not connected'}
    </span>
  );
}

interface IntegrationCardProps {
  integration: IntegrationStatus;
  busy: boolean;
  onConnect: (id: IntegrationId) => void;
  onDisconnect: (id: IntegrationId) => void;
}

function IntegrationCard({ integration, busy, onConnect, onDisconnect }: IntegrationCardProps) {
  const { id, name, color, initial, connected } = integration;

  return (
    <div className="flex items-center gap-3 p-4 bg-[var(--surface-1)] border border-[var(--line)] rounded-xl">
      {/* Logo placeholder */}
      <div
        className="w-9 h-9 rounded-lg flex items-center justify-center text-white text-sm font-bold shrink-0"
        style={{ background: color }}
        aria-hidden="true"
      >
        {initial}
      </div>

      {/* Name + status */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-[var(--ink-1)]">{name}</p>
        <div className="mt-0.5">
          <StatusBadge connected={connected} />
        </div>
      </div>

      {/* Action button */}
      <Button
        variant={connected ? 'ghost' : 'outline'}
        size="sm"
        disabled={busy}
        className={cn(
          'shrink-0 text-xs',
          connected
            ? 'text-red-600 border-red-300 hover:bg-red-50 dark:text-red-400 dark:border-red-800 dark:hover:bg-red-950'
            : '',
        )}
        onClick={() => (connected ? onDisconnect(id) : onConnect(id))}
      >
        {busy ? '…' : connected ? 'Disconnect' : 'Connect'}
      </Button>
    </div>
  );
}

/* ── Recap push config (roadmap 32 · I2/I3) ────────────────────────────────
 * Inline "which channel/page + auto-post" config for Slack/Notion, shown
 * under the card once connected. Slack's target is a channel id
 * (settings.defaultChannelId); Notion's is a database id (settings.defaultProjectId,
 * reusing the field the task-push feature already uses for "project").
 */
const RECAP_TARGET_FIELD: Record<string, string> = {
  slack: 'defaultChannelId',
  notion: 'defaultProjectId',
};
const RECAP_TARGET_LABEL: Record<string, string> = {
  slack: 'Recap channel ID',
  notion: 'Recap database ID',
};

function RecapConfigRow({
  connectionId,
  settings,
  targetField,
  targetLabel,
}: {
  connectionId: string;
  settings: Record<string, unknown> | null | undefined;
  targetField: string;
  targetLabel: string;
}) {
  const [target, setTarget] = useState(String(settings?.[targetField] ?? ''));
  const [autoPost, setAutoPost] = useState(Boolean(settings?.autoPostRecap));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      const res = await spreixFetch(`/api/connections/${connectionId}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [targetField]: target.trim(), autoPostRecap: autoPost }),
      });
      if (res.ok) setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] p-3 sm:col-span-2">
      <label className="text-xs font-medium text-[var(--ink-2)]">
        {targetLabel} (used for &quot;Send to&quot; on recordings + auto-post)
        <input
          type="text"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="e.g. C0123456789"
          className="mt-1 w-full rounded-md border border-[var(--line)] bg-[var(--surface-1)] px-2 py-1.5 text-sm text-[var(--ink-1)]"
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-[var(--ink-2)]">
        <input
          type="checkbox"
          checked={autoPost}
          onChange={(e) => setAutoPost(e.target.checked)}
          className="rounded border-[var(--line)]"
        />
        Auto-post the meeting recap here after each recording finishes
      </label>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={saving} onClick={handleSave} className="text-xs">
          {saving ? 'Saving…' : 'Save'}
        </Button>
        {saved && <span className="text-[11px] text-[var(--ink-3)]">Saved</span>}
      </div>
    </div>
  );
}

export function IntegrationsSection() {
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: connectionsData } = useQuery<ConnectionsApiResponse>({
    queryKey: ['connections'],
    queryFn: async () => {
      const res = await spreixFetch('/api/connections');
      if (!res.ok) throw new Error('Failed to fetch connections');
      return res.json();
    },
    staleTime: 60_000,
  });

  const integrations = useMemo<IntegrationStatus[]>(() => {
    if (!connectionsData?.providers) return FALLBACK_INTEGRATIONS;

    return connectionsData.providers
      .filter((p) => p.id in INTEGRATION_META)
      .map((p) => {
        const meta = INTEGRATION_META[p.id]!;
        return {
          id: p.id as IntegrationId,
          name: meta.name,
          color: meta.color,
          initial: meta.initial,
          connected: p.isConnected,
        };
      });
  }, [connectionsData]);

  const findConnectionId = (provider: string): string | null => {
    return connectionsData?.connections.find((c) => c.provider === provider)?.id ?? null;
  };

  const handleConnect = async (id: IntegrationId) => {
    setBusyId(id);
    setError(null);
    try {
      const redirectUri = `${spreixWebOrigin()}/api/auth/callback`;
      const res = await spreixFetch('/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: id, redirectUri }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error?.message ?? 'Failed to start connection');
      }
      const { authUrl } = (await res.json()) as { authUrl: string };
      spreixNavigate(authUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start connection');
      setBusyId(null);
    }
  };

  const handleDisconnect = async (id: IntegrationId) => {
    const connectionId = findConnectionId(id);
    if (!connectionId) {
      setError('No connection found to disconnect');
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      const res = await spreixFetch(`/api/connections?connectionId=${connectionId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error?.message ?? 'Failed to disconnect');
      }
      await queryClient.invalidateQueries({ queryKey: ['connections'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to disconnect');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="integrations-heading">
      <h2
        id="integrations-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        Integrations
      </h2>
      <p className="text-sm text-[var(--ink-3)] mb-5">
        Connect your tools so Spreix can push summaries, tasks, and notes
        automatically.
      </p>

      {error && (
        <p className="mb-4 text-xs text-[var(--danger)]">{error}</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        {integrations.map((integration) => {
          const targetField = RECAP_TARGET_FIELD[integration.id];
          const apiProvider = connectionsData?.providers.find((p) => p.id === integration.id);
          return (
            <div key={integration.id} className={targetField && integration.connected ? 'sm:col-span-2' : undefined}>
              <div className={targetField && integration.connected ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : undefined}>
                <IntegrationCard
                  integration={integration}
                  busy={busyId === integration.id}
                  onConnect={handleConnect}
                  onDisconnect={handleDisconnect}
                />
                {targetField && integration.connected && apiProvider?.connection && (
                  <RecapConfigRow
                    connectionId={apiProvider.connection.id}
                    settings={apiProvider.connection.settings}
                    targetField={targetField}
                    targetLabel={RECAP_TARGET_LABEL[integration.id]}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
