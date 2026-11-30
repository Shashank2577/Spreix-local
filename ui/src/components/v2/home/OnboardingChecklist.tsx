'use client';

/**
 * V2 Home — onboarding checklist.
 *
 * Derived entirely from real user data via existing endpoints:
 *  - Calendar connected   → GET /api/calendar?action=accounts (accounts.length > 0)
 *  - First recording      → GET /api/stats/dashboard (totalRecordings > 0)
 *  - First project        → GET /api/projects (total > 0)
 *  - API / MCP key        → GET /api/apikeys (keys.length > 0)
 *
 * Dismissal persists in localStorage. Hidden entirely once every step is
 * complete or after the user dismisses it.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck2, Video, FolderPlus, KeyRound, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const DISMISS_KEY = 'spreix.v2.onboarding.dismissed';

interface ChecklistStep {
  id: string;
  label: string;
  description: string;
  done: boolean;
  href: string;
  icon: typeof CalendarCheck2;
}

interface Props {
  enabled: boolean;
}

export function OnboardingChecklist({ enabled }: Props) {
  // localStorage is browser-only — read after mount to avoid SSR mismatch.
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => {
    setDismissed(window.localStorage.getItem(DISMISS_KEY) === 'true');
  }, []);

  const fetcher = (url: string) =>
    spreixFetch(url).then((r) => {
      if (!r.ok) throw new Error(`API error ${r.status}`);
      return r.json();
    });

  const calendar = useQuery({
    queryKey: ['onboarding-calendar'],
    queryFn: () => fetcher('/api/calendar?action=accounts'),
    enabled,
    staleTime: 300_000,
    retry: false,
  });

  const stats = useQuery({
    queryKey: ['onboarding-stats'],
    queryFn: () => fetcher('/api/stats/dashboard'),
    enabled,
    staleTime: 300_000,
    retry: false,
  });

  const projects = useQuery({
    queryKey: ['onboarding-projects'],
    queryFn: () => fetcher('/api/projects'),
    enabled,
    staleTime: 300_000,
    retry: false,
  });

  const apiKeys = useQuery({
    queryKey: ['onboarding-apikeys'],
    queryFn: () => fetcher('/api/apikeys'),
    enabled,
    staleTime: 300_000,
    retry: false,
  });

  if (!enabled || dismissed === null || dismissed) return null;

  const steps: ChecklistStep[] = [
    {
      id: 'calendar',
      label: 'Connect your calendar',
      description: 'Let Spreix see upcoming meetings so it can join automatically.',
      done: (calendar.data?.accounts ?? []).length > 0,
      href: '/v2/settings?section=calendar',
      icon: CalendarCheck2,
    },
    {
      id: 'recording',
      label: 'Record your first meeting',
      description: 'Any scheduled meeting with a meeting URL, or upload a file.',
      done: (stats.data?.totalRecordings ?? 0) > 0,
      href: '/v2/calendar',
      icon: Video,
    },
    {
      id: 'project',
      label: 'Create a project',
      description: 'Group related meetings to track decisions across them.',
      done: (projects.data?.total ?? projects.data?.data?.length ?? 0) > 0,
      href: '/v2/projects',
      icon: FolderPlus,
    },
    {
      id: 'apikey',
      label: 'Create an API or MCP key',
      description: 'For the hosted MCP server and REST API access.',
      done: (apiKeys.data?.keys ?? []).length > 0,
      href: '/v2/settings?section=mcp',
      icon: KeyRound,
    },
  ];

  const loading =
    calendar.isLoading || stats.isLoading || projects.isLoading || apiKeys.isLoading;
  if (loading) return null;

  const remaining = steps.filter((s) => !s.done);
  // All set — nothing to nudge about.
  if (remaining.length === 0) return null;

  const completed = steps.length - remaining.length;

  function handleDismiss() {
    window.localStorage.setItem(DISMISS_KEY, 'true');
    setDismissed(true);
  }

  return (
    <section
      aria-label="Getting started"
      className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--ink-1)]">
            Getting started
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--ink-3)]">
            {completed} of {steps.length} steps done
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss getting-started checklist"
          className="rounded-md p-1 text-[var(--ink-3)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink-1)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {steps.map((step) => (
          <li key={step.id}>
            <Link
              href={step.href}
              className={cn(
                'flex items-start gap-2.5 rounded-[var(--r-md)] border p-2.5 transition-colors',
                step.done
                  ? 'border-transparent bg-[var(--surface-2)] opacity-70'
                  : 'border-[var(--line)] bg-[var(--surface-0)] hover:border-[var(--accent)]',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                  step.done
                    ? 'border-transparent bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--line)] text-[var(--ink-3)]',
                )}
              >
                <step.icon className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    'block truncate text-[13px] font-medium',
                    step.done
                      ? 'text-[var(--ink-3)] line-through'
                      : 'text-[var(--ink-1)]',
                  )}
                >
                  {step.label}
                </span>
                <span className="mt-0.5 block text-[11.5px] leading-4 text-[var(--ink-3)]">
                  {step.description}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
