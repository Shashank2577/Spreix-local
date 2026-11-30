'use client';

/**
 * V2 Home / Dashboard page.
 *
 * Route: /v2/home
 * Design target: redesign/mockups/v2-home.html + v2-mobile-home.html
 *
 * Data sources (all existing endpoints, no new routes):
 *  - /api/stats/dashboard  → stats cards
 *  - /api/recordings       → recent recordings (RecentRecordings)
 *  - /api/saved-items      → pending tasks (RecentActivity)
 *  - /api/meetings/scheduled → today's calendar events (UpcomingEvents)
 *
 * Placeholder (no endpoint yet):
 *  - Outbox items (OutboxItem model is Slice 4 backend work)
 *  - Activity feed (no dedicated endpoint)
 *  - Active threads (Thread model is Slice 4 backend work)
 *  - Prior-meeting context pills in HeroCard
 *  - Stats: "decisions captured" and "talk balance" (not in /api/stats/dashboard)
 *
 * See redesign/plan/slice1-questions.md for open questions.
 */

import { isLocal } from '@/lib/local';
import { apiFetch as spreixFetch } from '@/lib/http';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Upload, Plus } from 'lucide-react';
import Link from 'next/link';
import { format, isToday } from 'date-fns';

import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { QueryErrorNotice } from '@/components/v2/query-error-notice';
import { Button } from '@/components/ui/v2/button';

import {
  HeroCard,
  StatsGrid,
  RecentRecordings,
  QuickActions,
  OnboardingChecklist,
  UpcomingEvents,
  RecentActivity,
  OutboxPreview,
  RightPanel,
  type StatItem,
  type RecentRecording,
  type ActivityTask,
  type UpcomingEvent,
  type OutboxItem,
  type ActivityItem,
  type ThreadItem,
} from '@/components/v2/home';

import { useV2UserContext } from '@/components/v2/UserContext';
import { useDashboardStats } from '@/hooks/use-recordings';
import { formatDuration } from '@/lib/utils';
import { greetingFor } from '@/lib/greeting';
import { V2_PREVIEW_FEATURES } from '@/lib/feature-flags';

/* ── backend endpoint types ──────────────────────────────────────────────────
 * These types mirror the response shapes from the Slice 2 backend endpoints.
 * If the backend report was not available, we fall back to showing nothing.
 */

interface PriorMeetingContext {
  recordingTitle: string;
  meetingDate: string;
  openDecisions: number;
  overdueActions: number;
  unansweredQuestions: number;
  attendeeNames: string[];
}

interface TeamMember {
  userId: string;
  name: string;
  avatarUrl: string;
  isOnline: boolean;
  lastSeen: string;
}

interface TeamPresence {
  members: TeamMember[];
}

/* ── helpers ──────────────────────────────────────────────────────────────── */

const fetcher = (url: string) =>
  spreixFetch(url).then((r) => {
    if (!r.ok) throw new Error(`API error ${r.status}`);
    return r.json();
  });

function todayLabel(now: Date): string {
  return format(now, 'EEEE, MMMM d');
}

/* ── static placeholder data ─────────────────────────────────────────────── */

// Outbox, activity, and threads are empty until Slice 4 backend ships.
// TODO (Slice 4): replace with API data for each of these.
const OUTBOX_PLACEHOLDERS: OutboxItem[] = [];
const ACTIVITY_PLACEHOLDERS: ActivityItem[] = [];
const THREAD_PLACEHOLDERS: ThreadItem[] = [];

/* ── data transform helpers ──────────────────────────────────────────────── */

type RawRecording = {
  id: string;
  title?: string | null;
  createdAt: string;
  durationSeconds?: number | null;
  participantCount?: number | null;
  status: string;
  hasAnalysis?: boolean;
  platform?: string | null;
};

function toRecentRecording(r: RawRecording): RecentRecording {
  return {
    id: r.id,
    title: r.title ?? 'Untitled recording',
    date: format(new Date(r.createdAt), 'MMM d'),
    duration: r.durationSeconds ? formatDuration(r.durationSeconds) : undefined,
    participantCount: r.participantCount ?? undefined,
    status: r.status,
    hasAnalysis: r.hasAnalysis,
  };
}

type RawTask = {
  id: string;
  userTitle?: string | null;
  userStatus?: string | null;
  userDueDate?: string | null;
  sourceTask?: { title?: string | null } | null;
  createdAt: string;
};

function toActivityTask(t: RawTask): ActivityTask {
  const isOverdue =
    t.userDueDate && new Date(t.userDueDate) < new Date();
  const dueLabel = isOverdue ? 'Overdue' : t.userDueDate ? 'Due soon' : undefined;
  const dueVariant: ActivityTask['dueVariant'] = isOverdue ? 'danger' : 'warn';

  return {
    id: t.id,
    title: t.userTitle ?? t.sourceTask?.title ?? 'Untitled task',
    status: t.userStatus ?? 'pending',
    dueLabel: dueLabel ?? undefined,
    dueVariant: dueLabel ? dueVariant : undefined,
  };
}

type RawMeeting = {
  id: string;
  title?: string | null;
  scheduledStart: string;
  scheduledEnd?: string | null;
  platform?: string | null;
  status: string;
  recordingId?: string | null;
};

const LIVE_WINDOW_MS = 4 * 60 * 60 * 1000;

function toUpcomingEvent(m: RawMeeting, now: Date): UpcomingEvent {
  const start = new Date(m.scheduledStart);
  const diffMin = Math.round((start.getTime() - now.getTime()) / 60000);

  let eventStatus: UpcomingEvent['status'] = 'later';
  let timeSub: string | undefined;

  // A meeting that started long ago is not live even if its row is stuck in
  // 'recording' (bot never reported completion) — only trust "live" inside this window.
  const end = m.scheduledEnd ? new Date(m.scheduledEnd) : null;
  const stillInProgress = end ? end.getTime() > now.getTime() : -diffMin * 60000 < LIVE_WINDOW_MS;
  const withinLiveWindow = -diffMin * 60000 < LIVE_WINDOW_MS;

  if ((m.status === 'recording' || m.status === 'active') && withinLiveWindow) {
    eventStatus = 'live';
    timeSub = 'now';
  } else if (diffMin <= 30 && diffMin > 0) {
    eventStatus = 'upcoming';
    timeSub = `in ${diffMin}m`;
  } else if (diffMin <= 0 && stillInProgress) {
    eventStatus = 'live';
    timeSub = 'now';
  }

  const timeStr = format(start, 'H:mm');
  const timeRange = end
    ? `${format(start, 'H:mm')} – ${format(end, 'H:mm')}`
    : timeStr;

  return {
    id: m.id,
    title: m.title ?? 'Untitled meeting',
    time: timeStr,
    timeSub,
    platform: m.platform ?? undefined,
    status: eventStatus,
    recordingId: m.recordingId ?? undefined,
    scheduledMeetingId: m.id,
  };
}

/* ── page component ──────────────────────────────────────────────────────── */

export default function V2HomePage() {
  const v2User = useV2UserContext();
  const isAuthLoading = !v2User.isLoaded;

  // Stats
  const {
    data: statsData,
    isLoading: statsLoading,
    error: statsError,
    refetch: refetchStats,
  } = useDashboardStats({ enabled: v2User.isLoaded });

  // Recent recordings (reuse existing endpoint)
  const {
    data: recordingsData,
    isLoading: recordingsLoading,
    error: recordingsError,
    refetch: refetchRecordings,
  } = useQuery({
    queryKey: ['recordings-v2-home', { pageSize: 5 }],
    queryFn: () => fetcher('/api/recordings?pageSize=5'),
    enabled: v2User.isLoaded,
    staleTime: 30_000,
  });

  // Pending tasks
  const {
    data: tasksData,
    isLoading: tasksLoading,
    error: tasksError,
    refetch: refetchTasks,
  } = useQuery({
    queryKey: ['saved-items-v2-home', v2User.email],
    queryFn: () =>
      fetcher('/api/saved-items?itemType=task&status=pending,in_progress&pageSize=6'),
    enabled: v2User.isLoaded,
    staleTime: 30_000,
  });

  // Today's meetings
  const {
    data: scheduledData,
    isLoading: scheduledLoading,
    error: scheduledError,
    refetch: refetchScheduled,
  } = useQuery({
    queryKey: ['meetings-v2-home-upcoming', v2User.email],
    queryFn: () => fetcher('/api/meetings/scheduled?type=upcoming&limit=5'),
    enabled: v2User.isLoaded,
    staleTime: 30_000,
  });

  // Past meetings today (for live/completed rows)
  const { data: pastData } = useQuery({
    queryKey: ['meetings-v2-home-past', v2User.email],
    queryFn: () => fetcher('/api/meetings/scheduled?type=past&limit=3'),
    enabled: v2User.isLoaded,
    staleTime: 30_000,
  });

  // ── Slice 2 new endpoints ─────────────────────────────────────────────────

  // Derive attendee emails from the first upcoming meeting for prior-context query
  const firstUpcomingMeeting: RawMeeting | undefined = (scheduledData?.data ?? [])[0];
  // The meeting list endpoint carries no attendee emails, so there is nothing
  // to ask /api/meetings/context about yet (see slice2-questions.md); the
  // query below resolves to null until the list returns attendees.
  const attendeeParam = '';

  // Prior meeting context — GET /api/meetings/context?attendees=<comma-list>
  const { data: priorContextData } = useQuery<PriorMeetingContext | null>({
    queryKey: ['meetings-context', attendeeParam],
    queryFn: () =>
      attendeeParam
        ? fetcher(`/api/meetings/context?attendees=${encodeURIComponent(attendeeParam)}`)
        : Promise.resolve(null),
    enabled: v2User.isLoaded && !!firstUpcomingMeeting,
    staleTime: 60_000,
  });

  // Team presence — GET /api/team/presence, 30s polling
  const { data: presenceData } = useQuery<TeamPresence | null>({
    queryKey: ['team-presence'],
    queryFn: () => fetcher('/api/team/presence'),
    enabled: v2User.isLoaded,
    staleTime: 30_000,
    refetchInterval: 30_000,
  });

  // A failed section must say so — otherwise a 500 renders as "no meetings,
  // no tasks", which is indistinguishable from a new, empty account.
  const failedSections = [
    statsError && 'stats',
    recordingsError && 'recordings',
    tasksError && 'tasks',
    scheduledError && 'meetings',
  ].filter(Boolean) as string[];
  const retryFailedSections = () => {
    if (statsError) refetchStats();
    if (recordingsError) refetchRecordings();
    if (tasksError) refetchTasks();
    if (scheduledError) refetchScheduled();
  };

  /* ── derived data ──────────────────────────────────────────────────────── */

  // One "now" per mount: a new Date() every render made every memo below
  // recompute on every render.
  const [now] = useState(() => new Date());

  const stats = useMemo<StatItem[]>(() => {
    if (!statsData) return [];
    return [
      {
        label: 'Meetings recorded',
        value: statsData.totalRecordings ?? 0,
        sub: 'all time',
      },
      {
        label: 'Hours recorded',
        value: `${Math.round((statsData.totalMinutes ?? 0) / 60)}h`,
        sub: 'total',
      },
      {
        label: 'Scheduled today',
        value: statsData.scheduledToday ?? 0,
        sub: 'on calendar',
      },
      {
        label: 'Live right now',
        value: statsData.liveRecordings ?? 0,
        sub: 'recording',
      },
    ];
  }, [statsData]);

  const recordings = useMemo<RecentRecording[]>(() => {
    const raw: RawRecording[] = recordingsData?.data ?? [];
    return raw.slice(0, 5).map(toRecentRecording);
  }, [recordingsData]);

  const tasks = useMemo<ActivityTask[]>(() => {
    const raw: RawTask[] = tasksData?.data ?? [];
    return raw.map(toActivityTask);
  }, [tasksData]);

  const todayEvents = useMemo<UpcomingEvent[]>(() => {
    const upcoming: RawMeeting[] = scheduledData?.data ?? [];
    const past: RawMeeting[] = pastData?.data ?? [];
    const combined = [...past, ...upcoming];
    return combined
      .filter((m) => isToday(new Date(m.scheduledStart)))
      .map((m) => toUpcomingEvent(m, now))
      .slice(0, 5);
  }, [scheduledData, pastData, now]);

  // Upcoming meeting for hero card (first non-past scheduled)
  const heroMeeting = useMemo(() => {
    const upcoming: RawMeeting[] = scheduledData?.data ?? [];
    const next = upcoming.find((m) => m.status !== 'recording');
    if (!next) return null;

    const start = new Date(next.scheduledStart);
    const end = next.scheduledEnd ? new Date(next.scheduledEnd) : null;
    const diffMin = Math.round((start.getTime() - now.getTime()) / 60000);
    return {
      title: next.title ?? 'Untitled meeting',
      startsSoon: diffMin > 0 && diffMin <= 120 ? `in ${diffMin} min` : undefined,
      timeRange: end
        ? `${format(start, 'H:mm')} – ${format(end, 'H:mm')}`
        : format(start, 'H:mm'),
      platform: next.platform ?? undefined,
      scheduledMeetingId: next.id,
    };
  }, [scheduledData, now]);

  /* ── loading state ─────────────────────────────────────────────────────── */

  const isPageLoading = isAuthLoading || statsLoading;

  if (isPageLoading) {
    return (
      <PageShell
        user={{
          name: '',
          email: '',
          onSettings: () => {},
        }}
        eyebrow={todayLabel(now)}
        title="Loading…"
      >
        <div className="pb-12">
          <PageSkeleton />
        </div>
      </PageShell>
    );
  }

  const firstName = v2User.name?.split(' ')[0] ?? v2User.email?.split('@')[0] ?? '';

  /* ── render ─────────────────────────────────────────────────────────────── */

  return (
    <PageShell
      user={{
        name: v2User.name,
        email: v2User.email,
        avatarUrl: v2User.imageUrl || undefined,
        onSettings: () => {},
      }}
      eyebrow={todayLabel(now)}
      title={greetingFor(now, firstName)}
      topbarActions={isLocal() ? (
          <Button variant="accent" size="sm" asChild>
            <Link href="/record" data-testid="local-record-home"><Plus className="h-3.5 w-3.5" />Record now</Link>
          </Button>
        ) : (
        <>
          <Button variant="secondary" size="sm" asChild>
            <Link href="/v2/library">
              <Upload className="h-3.5 w-3.5" />
              Upload
            </Link>
          </Button>
          <Button variant="accent" size="sm" asChild>
            <Link href="/v2/calendar">
              <Plus className="h-3.5 w-3.5" />
              Schedule bot
            </Link>
          </Button>
        </>
      )}
    >
      {/* Three-column layout: [main content] [right panel] */}
      <div className="flex gap-6 pb-12 xl:items-start">
        {/* ── Main content column ──────────────────────────────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col gap-6">

          {failedSections.length > 0 && (
            <QueryErrorNotice
              message={`Couldn't load your ${failedSections.join(', ')}. What's shown may be incomplete.`}
              onRetry={retryFailedSections}
            />
          )}

          {/* Quick actions row */}
          <QuickActions />

          {/* Onboarding checklist (real data; dismissible, hidden when complete) */}
          {!isLocal() && <OnboardingChecklist enabled={v2User.isLoaded} />}

          {/* Hero — upcoming meeting (or a quiet no-meetings note) */}
          <HeroCard
            meeting={heroMeeting}
            priorContext={priorContextData ?? null}
          />

          {/* Stats grid */}
          <StatsGrid stats={stats} isLoading={statsLoading} />

          {/* Latest recap — top recording */}
          <RecentRecordings
            recordings={recordings.slice(0, 1)}
            isLoading={recordingsLoading}
          />

          {/* Two-column split: Today + Outbox (Outbox hidden until backend ships) */}
          {V2_PREVIEW_FEATURES ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <UpcomingEvents events={todayEvents} isLoading={scheduledLoading} />
              <OutboxPreview
                items={OUTBOX_PLACEHOLDERS}
                totalCount={OUTBOX_PLACEHOLDERS.length}
              />
            </div>
          ) : (
            <UpcomingEvents events={todayEvents} isLoading={scheduledLoading} />
          )}

          {/* Tasks */}
          <RecentActivity
            tasks={tasks}
            totalOpen={tasks.filter((t) => t.status !== 'completed').length}
            isLoading={tasksLoading}
          />

          {/* Recent recordings full list */}
          <RecentRecordings
            recordings={recordings}
            isLoading={recordingsLoading}
          />

          {/* End of today */}
          <p className="text-center text-[11px] text-[var(--ink-3)]">
            End of today ·{' '}
            <Link
              href="/v2/library"
              className="text-[var(--ink-2)] hover:underline"
            >
              Show all recordings
            </Link>
          </p>
        </div>

        {/* ── Right panel (xl+) — activity feed + threads are mock until
            backend ships; hide them in prod. Presence is real, keep it. */}
        {(V2_PREVIEW_FEATURES || presenceData) && (
          <RightPanel
            activityItems={V2_PREVIEW_FEATURES ? ACTIVITY_PLACEHOLDERS : []}
            threads={V2_PREVIEW_FEATURES ? THREAD_PLACEHOLDERS : []}
            presence={presenceData ?? undefined}
          />
        )}
      </div>
    </PageShell>
  );
}
