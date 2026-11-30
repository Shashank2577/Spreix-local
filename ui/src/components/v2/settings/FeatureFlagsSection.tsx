'use client';

/**
 * V2 Settings — Feature switches section (spec §7).
 *
 * Per-org, DB-backed runtime feature flags: each AI-costing module can be
 * individually switched off to control spend. Admin/owner only for edits;
 * other roles see a read-only view. Every card carries an in-depth
 * "What does this do?" explainer fed by FLAG_METADATA below so an admin
 * knows exactly what they're paying for before toggling.
 *
 * Data: GET /api/org/flags; mutations PATCH /api/org/flags with optimistic
 * rollback on failure.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ChevronDown,
  Coins,
  Info,
  Bot,
  MonitorPlay,
  BellRing,
} from 'lucide-react';
import { Switch } from '@/components/ui/v2/switch';
import { cn } from '@/lib/utils';

type FlagKey = 'autonomous_agents' | 'visual_pipeline' | 'contradiction_alerts';

interface FlagState {
  key: FlagKey;
  enabled: boolean;
  updatedAt: string | null;
}

interface FlagMetadata {
  name: string;
  icon: React.ReactNode;
  /** One-line summary shown under the title. */
  summary: string;
  /** In-depth explainer — what it does, what it costs, what happens when off. */
  detail: string[];
  costHint: string;
  /** Where the feature this switch controls is managed. */
  link?: { href: string; label: string };
}

const FLAG_METADATA: Record<FlagKey, FlagMetadata> = {
  autonomous_agents: {
    name: 'Autonomous Agents',
    icon: <Bot className="h-4 w-4" />,
    summary:
      'Agents with auto-run rules run once a meeting’s analysis finishes; drafts wait for the meeting owner’s approval.',
    detail: [
      'When ON: any agent that has an auto-run rule (a person’s own, or an organization-wide one an admin set up) runs by itself in the background as soon as a matching meeting’s analysis finishes. Each run reads up to 100k characters of transcript and leaves a review-ready draft in the meeting owner’s Outbox.',
      'Nothing ships without the owner: agent output always lands in the Outbox as pending. Emails, task exports and Slack or Notion posts are only delivered after the owner approves them, and every email carries an unsubscribe link.',
      'Cost impact: the largest single lever here — one AI action per agent run (~$0.015+ depending on transcript length), refunded when a run produces nothing or fails. Delivering an approved email or post is one more AI action. A team running 3 agents on every meeting pays ~$0.045/meeting.',
      'When OFF: rules stay saved but show as paused, and a meeting that finishes while it is off is recorded as skipped (and never run afterwards). A run that was already queued when you switch it off is skipped too, at no charge. You can still run any agent manually from a recording page.',
    ],
    costHint: '~$0.015 per agent run · highest-cost module',
    link: { href: '/v2/agents/auto-run', label: 'Manage auto-run rules' },
  },
  visual_pipeline: {
    name: 'Visual Pipeline',
    icon: <MonitorPlay className="h-4 w-4" />,
    summary: 'Captures and analyzes screen-share frames during recorded meetings.',
    detail: [
      'When ON: when a participant shares their screen, the bot captures sample frames, merges them with speaker segments into a visual timeline, and captions each frame with a vision model. You get a "Visual" tab on the recording showing exactly what was on screen at each moment.',
      'Useful for demos, design reviews and architecture discussions where half the content was on screen, not spoken.',
      'Cost impact: Gemini vision calls per captured frame plus video processing (~$0.008 per screen-share-heavy meeting). Also uses ffmpeg/Gemini Files storage quota.',
      'When OFF: recordings keep audio + transcript only. Screen-share periods appear as timestamps but with no frames or captions.',
    ],
    costHint: '~$0.008 per meeting · only when screens are shared',
  },
  contradiction_alerts: {
    name: 'Contradiction Alerts',
    icon: <BellRing className="h-4 w-4" />,
    summary: 'Notifies you when a new decision replaces or conflicts with an earlier one.',
    detail: [
      'When ON: after each meeting is analyzed, we check the project\'s decision log (the same data behind the Conflicts tab) for superseded or contradicted decisions not already alerted, and create an in-app notification linking straight to it — optionally also an email if your "Email notifications" preference is on.',
      'Cost impact: none. This only reads the decision log that is already built — no extra LLM call, no AI-action quota consumed.',
      'When OFF: the Conflicts tab still works, you just have to remember to check it — no alerts are created.',
    ],
    costHint: '$0 — read-only, no LLM call · defaults ON',
  },
};

export function FeatureFlagsSection() {
  const [flags, setFlags] = useState<FlagState[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<FlagKey | null>(null);
  const [expanded, setExpanded] = useState<FlagKey | null>(null);

  const fetchFlags = useCallback(async () => {
    setError(null);
    try {
      const res = await spreixFetch('/api/org/flags');
      if (!res.ok) throw new Error('Failed to load feature switches');
      const data = (await res.json()) as { flags: FlagState[]; canManage: boolean };
      setFlags(data.flags);
      setCanManage(data.canManage);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    }
  }, []);

  useEffect(() => {
    fetchFlags();
  }, [fetchFlags]);

  async function updateFlag(key: FlagKey, patch: { enabled: boolean }) {
    if (!flags || !canManage) return;
    const previous = flags;
    // Optimistic update
    setFlags((cur) =>
      cur?.map((f) => (f.key === key ? { ...f, ...patch } : f)) ?? cur
    );
    setSavingKey(key);
    try {
      const res = await spreixFetch('/api/org/flags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, ...patch }),
      });
      if (!res.ok) throw new Error('Failed to save');
    } catch {
      setFlags(previous); // roll back
      setError('Could not save the change — please retry.');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <section aria-labelledby="feature-flags-heading" className="max-w-3xl">
      <h2
        id="feature-flags-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        Feature Switches
      </h2>
      <p className="text-sm text-[var(--ink-3)] mb-5">
        Each AI-powered module can be switched independently. Turn modules off
        to control costs — core transcription and search always work.
        {!canManage && flags !== null && (
          <span className="mt-1 block text-xs text-[var(--ink-4)]">
            Read-only — admin access is required to change these settings.
          </span>
        )}
      </p>

      {error && (
        <div className="mb-4 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-4">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
            <AlertCircle className="h-4 w-4" />
            {error}
          </div>
        </div>
      )}

      {!flags ? (
        <p className="text-sm text-[var(--ink-3)]">Loading…</p>
      ) : (
        <div className="space-y-3">
          {flags.map((flag) => {
            const meta = FLAG_METADATA[flag.key];
            if (!meta) return null;
            const isOpen = expanded === flag.key;
            return (
              <div
                key={flag.key}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface-1)]"
              >
                <div className="flex items-start gap-3 p-4">
                  <span
                    aria-hidden
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"
                  >
                    {meta.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[var(--ink-1)]">{meta.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--ink-3)]">{meta.summary}</p>
                    <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-3)]">
                      <Coins className="h-3 w-3" />
                      {meta.costHint}
                    </p>
                  </div>
                  <Switch
                    checked={flag.enabled}
                    onCheckedChange={(v) => updateFlag(flag.key, { enabled: v })}
                    disabled={!canManage || savingKey === flag.key}
                    className="shrink-0 mt-1"
                    aria-label={`Toggle ${meta.name}`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : flag.key)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center gap-1.5 border-t border-[var(--line)] px-4 py-2 text-left text-[11px] font-medium text-[var(--ink-3)] hover:text-[var(--ink-1)] hover:bg-[var(--surface-2)] transition-colors rounded-b-xl"
                >
                  <Info className="h-3 w-3" />
                  What does this do?
                  <ChevronDown
                    className={cn(
                      'ml-auto h-3.5 w-3.5 transition-transform',
                      isOpen && 'rotate-180'
                    )}
                  />
                </button>
                {isOpen && (
                  <div className="space-y-2 border-t border-[var(--line)] bg-[var(--surface-2)] px-4 py-3 rounded-b-xl">
                    {meta.detail.map((para, i) => (
                      <p key={i} className="text-xs leading-relaxed text-[var(--ink-2)]">
                        {para}
                      </p>
                    ))}
                    {meta.link && (
                      <p className="text-xs">
                        <Link href={meta.link.href} className="font-medium text-[var(--accent)] underline-offset-2 hover:underline">
                          {meta.link.label}
                        </Link>
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {canManage && (
            <p className="pt-1 text-[11px] text-[var(--ink-4)]">
              Changes take effect within a few seconds and apply to your whole
              workspace. Every change is recorded in the audit log.
            </p>
          )}
        </div>
      )}

    </section>
  );
}
