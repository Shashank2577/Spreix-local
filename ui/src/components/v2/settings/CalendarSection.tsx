'use client';

/**
 * V2 Settings — Calendar section.
 *
 * Ports V1 /dashboard/settings/calendar functionality onto v2 tokens:
 * connected accounts (reconnect/disconnect/sync), Composio-backed Google
 * connect + Microsoft OAuth, and the upcoming-events list with per-event
 * "add bot" scheduling.
 *
 * Endpoints (same as V1):
 *   GET    /api/calendar?timezone=…        → { accounts, events }
 *   POST   /api/calendar  { action: 'connect' | 'sync', provider, redirectUri, returnUrl }
 *   DELETE /api/calendar?accountId=…
 *   POST   /api/calendar/schedule          → schedule bot for one event
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixNavigate, spreixWebOrigin } from '@/native/web-links';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarDays,
  Check,
  Clock,
  ExternalLink,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { cn } from '@/lib/utils';

const TIMEZONE_STORAGE_KEY = 'calendar-timezone';

interface CalendarAccount {
  id: string;
  provider: string;
  email: string;
  lastSyncedAt: string | null;
  syncEnabled: boolean;
  status?: 'connected' | 'needs_reconnect' | 'error';
  error?: string;
}

interface UpcomingEvent {
  id: string;
  calendarAccountId: string;
  title: string;
  startTime: string;
  endTime?: string;
  meetingUrl: string | null;
  platform: string | null;
  attendees: number;
  isScheduled: boolean;
}

interface CalendarResponse {
  accounts?: CalendarAccount[];
  events?: UpcomingEvent[];
}

/** Parse event time as UTC (Microsoft returns UTC without a 'Z' suffix). */
function parseEventTimeAsUTC(timeStr: string): Date {
  if (timeStr.match(/Z|[+-]\d{2}:\d{2}$/)) return new Date(timeStr);
  return new Date(timeStr + 'Z');
}

const GoogleIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z" />
  </svg>
);

const MicrosoftIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M0 0h11.377v11.372H0zm12.623 0H24v11.372H12.623zM0 12.623h11.377V24H0zm12.623 0H24V24H12.623z" />
  </svg>
);

export function CalendarSection() {
  const queryClient = useQueryClient();

  const [connecting, setConnecting] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Timezone: saved preference → browser → UTC. Display-only.
  const [userTimezone, setUserTimezone] = useState('UTC');
  useEffect(() => {
    const saved = localStorage.getItem(TIMEZONE_STORAGE_KEY);
    setUserTimezone(saved ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  const { data, isLoading } = useQuery<CalendarResponse>({
    queryKey: ['calendar-settings', userTimezone],
    queryFn: async () => {
      const res = await spreixFetch(
        `/api/calendar?timezone=${encodeURIComponent(userTimezone)}`,
      );
      if (!res.ok) throw new Error('Failed to load calendar data');
      return res.json();
    },
    staleTime: 30_000,
  });

  const accounts = data?.accounts ?? [];
  const events = data?.events ?? [];

  async function handleConnect(provider: 'google' | 'microsoft') {
    setConnecting(provider);
    setError(null);
    try {
      const res = await spreixFetch('/api/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          action: 'connect',
          redirectUri: `${spreixWebOrigin()}/api/calendar/callback`,
          returnUrl: '/v2/settings?section=calendar',
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json?.error?.message ?? 'Failed to start connection');
      }
      const { authUrl, alreadyConnected } = await res.json();
      if (authUrl) {
        if (alreadyConnected) {
          // Idempotent connect — already linked, just refresh.
          await queryClient.invalidateQueries({ queryKey: ['calendar-settings'] });
        } else {
          spreixNavigate(authUrl);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start connection');
    } finally {
      setConnecting(null);
    }
  }

  async function handleDisconnect(accountId: string, email: string) {
    if (!confirm(`Disconnect ${email}?`)) return;
    setDisconnecting(accountId);
    setError(null);
    try {
      const res = await spreixFetch(`/api/calendar?accountId=${accountId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json?.error?.message ?? 'Failed to disconnect');
      }
      await queryClient.invalidateQueries({ queryKey: ['calendar-settings'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to disconnect');
    } finally {
      setDisconnecting(null);
    }
  }

  async function handleSync() {
    setSyncing(true);
    setError(null);
    try {
      await spreixFetch('/api/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      });
      await queryClient.invalidateQueries({ queryKey: ['calendar-settings'] });
    } catch {
      setError('Sync failed');
    } finally {
      setSyncing(false);
    }
  }

  async function handleScheduleBot(event: UpcomingEvent) {
    if (!event.meetingUrl) return;
    setScheduling(event.id);
    setError(null);
    try {
      const res = await spreixFetch('/api/calendar/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          calendarEventId: event.id,
          calendarAccountId: event.calendarAccountId,
          meetingUrl: event.meetingUrl,
          title: event.title,
          scheduledStart: event.startTime,
          scheduledEnd: event.endTime,
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json?.error?.message ?? 'Failed to schedule notetaker');
      }
      await queryClient.invalidateQueries({ queryKey: ['calendar-settings'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to schedule notetaker');
    } finally {
      setScheduling(null);
    }
  }

  function formatEventTime(startTime: string, endTime?: string): string {
    const start = parseEventTimeAsUTC(startTime);
    const opts: Intl.DateTimeFormatOptions = {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: userTimezone,
    };
    let result = start.toLocaleDateString('en-US', opts);
    if (endTime) {
      result += ` – ${parseEventTimeAsUTC(endTime).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: userTimezone,
      })}`;
    }
    return result;
  }

  return (
    <section aria-labelledby="calendar-heading" className="max-w-2xl">
      <h2
        id="calendar-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        Calendar
      </h2>
      <div className="flex items-start justify-between gap-3 mb-5">
        <p className="text-sm text-[var(--ink-3)]">
          Connect calendars so Spreix can auto-join and record your meetings.
        </p>
        {accounts.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleSync}
            disabled={syncing}
            className="shrink-0 gap-1.5"
          >
            <RefreshCw className={cn('h-3 w-3', syncing && 'animate-spin')} />
            {syncing ? 'Syncing…' : 'Sync now'}
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-3">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[var(--danger)]" />
          <span className="text-[13px] text-[var(--ink-2)]">{error}</span>
        </div>
      )}

      {/* Connected accounts */}
      <div className="space-y-2 mb-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
          Connected calendars
        </p>
        {isLoading ? (
          <p className="text-sm text-[var(--ink-3)]">Loading…</p>
        ) : accounts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-1)] px-4 py-6 text-center text-sm text-[var(--ink-3)]">
            No calendars connected yet.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-1)]">
            {accounts.map((account) => (
              <li key={account.id} className="flex items-center gap-3 p-3">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--ink-2)]">
                  {account.provider === 'google' ? (
                    <GoogleIcon className="h-4 w-4" />
                  ) : (
                    <MicrosoftIcon className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--ink-1)]">
                    {account.email}
                  </p>
                  <p
                    className={cn(
                      'text-[11px] mt-0.5',
                      account.status && account.status !== 'connected'
                        ? 'text-[var(--warn)]'
                        : 'text-[var(--ink-3)]',
                    )}
                  >
                    {account.status === 'needs_reconnect'
                      ? 'Token expired — please reconnect'
                      : account.status === 'error'
                        ? (account.error ?? 'Failed to sync')
                        : account.lastSyncedAt
                          ? `Synced ${new Date(account.lastSyncedAt).toLocaleTimeString()}`
                          : 'Not synced yet'}
                  </p>
                </div>
                {account.status === 'needs_reconnect' && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={connecting === account.provider}
                    onClick={() => handleConnect(account.provider as 'google' | 'microsoft')}
                    className="shrink-0 gap-1.5"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reconnect
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={disconnecting === account.id}
                  onClick={() => handleDisconnect(account.id, account.email)}
                  className="shrink-0 gap-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
                >
                  <Trash2 className="h-3 w-3" />
                  {disconnecting === account.id ? '…' : 'Disconnect'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Add calendar */}
      <div className="bg-[var(--surface-1)] border border-dashed border-[var(--line)] rounded-xl p-4 space-y-2 mb-6">
        <p className="text-sm font-medium text-[var(--ink-2)]">
          Add another calendar
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            variant="outline"
            onClick={() => handleConnect('google')}
            disabled={connecting === 'google'}
            className="w-full justify-start gap-2"
          >
            {connecting === 'google' ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <GoogleIcon className="h-4 w-4 text-[#4285F4]" />
            )}
            Add Google Account
          </Button>
          <Button
            variant="outline"
            onClick={() => handleConnect('microsoft')}
            disabled={connecting === 'microsoft'}
            className="w-full justify-start gap-2"
          >
            {connecting === 'microsoft' ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <MicrosoftIcon className="h-4 w-4 text-[#00A4EF]" />
            )}
            Add Outlook Account
          </Button>
        </div>
      </div>

      {/* Upcoming events */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
            Upcoming events
          </p>
          <span className="text-[11px] text-[var(--ink-3)]">
            {events.length} found
          </span>
        </div>
        {isLoading ? (
          <p className="text-sm text-[var(--ink-3)]">Loading…</p>
        ) : events.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-1)] px-4 py-8 text-center">
            <CalendarDays className="mx-auto h-6 w-6 text-[var(--ink-3)]" />
            <p className="mt-2 text-sm text-[var(--ink-2)]">No events found</p>
            <p className="mt-1 text-xs text-[var(--ink-3)]">
              No events in the next 30 days. Try syncing manually.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {events.map((event) => (
              <li
                key={event.id}
                className={cn(
                  'flex items-start justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-1)] p-3',
                  !event.meetingUrl && 'opacity-75',
                )}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--ink-1)]" title={event.title}>
                    {event.title}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--ink-3)]">
                    <Clock className="h-3 w-3" />
                    {formatEventTime(event.startTime, event.endTime)}
                  </p>
                  {event.meetingUrl ? (
                    <a
                      href={event.meetingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--ink-2)] hover:text-[var(--accent)] hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {event.platform ?? 'Meeting link'}
                    </a>
                  ) : (
                    <span className="mt-1 inline-block text-[11px] italic text-[var(--ink-4)]">
                      No video link detected
                    </span>
                  )}
                </div>
                {event.meetingUrl &&
                  (event.isScheduled ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--positive-soft)] px-2 py-1 text-[11px] font-medium text-[var(--positive)]">
                      <Check className="h-3 w-3" />
                      Scheduled
                    </span>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={scheduling === event.id}
                      onClick={() => handleScheduleBot(event)}
                      className="shrink-0 gap-1"
                    >
                      <Plus className="h-3 w-3" />
                      {scheduling === event.id ? 'Adding…' : 'Add bot'}
                    </Button>
                  ))}
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-[var(--ink-4)]">
          Meetings need a valid video link (Zoom, Teams, Meet). We check the
          next 30 days of events.
        </p>
      </div>
    </section>
  );
}
