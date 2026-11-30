'use client';

/**
 * V2 Analytics page.
 *
 * Route: /v2/analytics
 * Design target: redesign/mockups/v2-analytics.html (desktop)
 *                redesign/mockups/v2-mobile-analytics.html (mobile)
 *
 * Data (both follow the period selector):
 *   GET /api/analytics?period=           → AnalyticsData (lib/analytics/queries)
 *   GET /api/analytics/speakers?period=  → talk time (roadmap 30 · G3)
 *
 *  - stats: the selected period's meetings / hours / action items (with the
 *    share completed) / decisions, each with its change vs the previous period
 *  - activity + action-items charts: recentActivity — one zero-filled bucket
 *    per day (week, month) or week (quarter)
 *  - topics: the period's most frequent insight types
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { BarChart2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { QueryErrorNotice } from '@/components/v2/query-error-notice';
import { useV2UserContext } from '@/components/v2/UserContext';
import {
  PeriodSelector,
  StatsOverview,
  SpeakerBreakdown,
  TopicTrends,
  type AnalyticsPeriod,
  type MeetingStats,
  type TopicTrend,
  type ActivityDataPoint,
  type SpeakerStats,
} from '@/components/v2/analytics';
import { ChartSkeleton } from '@/components/v2/analytics/ChartSkeleton';
import type { AnalyticsData } from '@/lib/analytics/queries';

// recharts is only used by these two charts: load it with them, after the
// page shell, instead of in the route's first-load bundle.
const MeetingActivityChart = dynamic(
  () => import('@/components/v2/analytics/MeetingActivityChart').then((m) => m.MeetingActivityChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);
const ActionItemsChart = dynamic(
  () => import('@/components/v2/analytics/ActionItemsChart').then((m) => m.ActionItemsChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

/* ── Transform helpers ──────────────────────────────────────────────────── */

function toStats(api: AnalyticsData): MeetingStats {
  return {
    totalMeetings: api.current.meetings,
    totalHours: api.current.hours,
    actionItemsCreated: api.current.tasks,
    actionItemsCompleted: api.current.tasksCompleted,
    decisionsCaptures: api.current.decisions,
    deltasMeetings: api.totalMeetingsChange,
    deltasHours: api.hoursRecordedChange,
    deltasActionItems: api.tasksChange,
    deltasDecisions: api.decisionsChange,
  };
}

/** Axis label for a bucket: weekday for a 7-day view, date otherwise. */
function bucketLabel(api: AnalyticsData, date: string): string {
  const day = parseISO(date);
  if (api.window.bucket === 'week') return format(day, 'MMM d');
  return api.period === 'week' ? format(day, 'EEE') : format(day, 'd');
}

function toActivityPoints(api: AnalyticsData): ActivityDataPoint[] {
  return api.recentActivity.map((item) => ({
    date: item.date,
    label: bucketLabel(api, item.date),
    meetings: item.meetings,
    created: item.tasks,
    completed: item.tasksCompleted,
  }));
}

function toTopicTrends(api: AnalyticsData): TopicTrend[] {
  // Direction vs the previous equal-length period.
  return api.topTopics.map((item) => ({
    label: item.topic,
    count: item.count,
    trend:
      item.count > item.previousCount ? 'up' : item.count < item.previousCount ? 'down' : 'flat',
  }));
}

/* ── talk-time (GET /api/analytics/speakers, roadmap 30 · G3) ───────────── */

interface SpeakersApiResponse {
  speakers: {
    speakerLabel: string;
    displayName: string;
    totalSeconds: number;
    meetingCount: number;
    percent: number;
  }[];
  meetingCount: number;
  avgMeetingHours: number;
  totalMeetingHours: number;
}

const SPEAKER_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6'];

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function toSpeakerStats(api: SpeakersApiResponse): SpeakerStats[] {
  return api.speakers.map((s, i) => ({
    id: s.speakerLabel,
    name: s.displayName.length > 12 ? `${s.displayName.slice(0, 11)}…` : s.displayName,
    initials: initialsOf(s.displayName),
    talkPercent: s.percent,
    totalMinutes: Math.round(s.totalSeconds / 60),
    avatarColor: SPEAKER_COLORS[i % SPEAKER_COLORS.length],
  }));
}

/* ── page component ───────────────────────────────────────────────────────── */

export default function AnalyticsPage() {
  const { name, email, imageUrl, isLoaded } = useV2UserContext();
  const [period, setPeriod] = useState<AnalyticsPeriod>('week');

  const {
    data: apiData,
    isLoading,
    error: analyticsError,
    refetch: refetchAnalytics,
  } = useQuery<AnalyticsData>({
    queryKey: ['analytics', period],
    queryFn: async () => {
      const res = await spreixFetch(`/api/analytics?period=${period}`);
      if (!res.ok) throw new Error('Could not load analytics');
      return res.json();
    },
    enabled: isLoaded,
    staleTime: 60_000,
  });

  const {
    data: speakersData,
    isLoading: speakersLoading,
    error: speakersError,
    refetch: refetchSpeakers,
  } = useQuery<SpeakersApiResponse>({
    queryKey: ['analytics-speakers', period],
    queryFn: async () => {
      const res = await spreixFetch(`/api/analytics/speakers?period=${period}`);
      if (!res.ok) throw new Error('Could not load talk time');
      return res.json();
    },
    enabled: isLoaded,
    staleTime: 60_000,
  });

  const speakerStats = useMemo<SpeakerStats[]>(
    () => (speakersData ? toSpeakerStats(speakersData) : []),
    [speakersData],
  );

  const stats = useMemo<MeetingStats | null>(
    () => (apiData ? toStats(apiData) : null),
    [apiData],
  );

  const activityData = useMemo<ActivityDataPoint[]>(
    () => (apiData ? toActivityPoints(apiData) : []),
    [apiData],
  );

  const topicTrends = useMemo<TopicTrend[]>(
    () => (apiData ? toTopicTrends(apiData) : []),
    [apiData],
  );

  /* ── auth guard ───────────────────────────────────────────────────────── */

  if (!isLoaded) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Analytics"
        title="Loading…"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  const userName = name || email;

  /* ── render ───────────────────────────────────────────────────────────── */

  return (
    <PageShell
      user={{
        name: userName,
        email: email,
        avatarUrl: imageUrl || undefined,
        onSettings: () => {},
      }}
      eyebrow="Analytics"
      title="Insights"
      topbarActions={
        <PeriodSelector value={period} onChange={setPeriod} />
      }
    >
      <div className="pb-24">
        {analyticsError && (
          <QueryErrorNotice
            className="mb-4"
            message={(analyticsError as Error).message}
            onRetry={() => refetchAnalytics()}
          />
        )}

        {/* ── Stats overview ──────────────────────────────────────────────── */}
        <section className="mb-6">
          <StatsOverview
            stats={isLoading ? null : stats}
            isLoading={isLoading}
          />
        </section>

        {/* ── Charts grid ─────────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Meeting activity — one bar per bucket of the period */}
          <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-5">
            <SectionHeader
              icon={<BarChart2 className="h-4 w-4" />}
              title="Meeting activity"
            />
            <MeetingActivityChart
              data={isLoading ? [] : activityData}
              isLoading={isLoading}
            />
          </div>

          {/* Action items extracted per bucket, and how many of those are done. */}
          <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-5">
            <SectionHeader
              icon={<span className="text-sm">✓</span>}
              title="Action items: created vs completed"
            />
            <ActionItemsChart
              data={isLoading ? [] : activityData}
              isLoading={isLoading}
            />
          </div>

          {/* Speaker breakdown — GET /api/analytics/speakers (roadmap 30 · G3) */}
          <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-5">
            <SectionHeader
              icon={<span className="text-sm">🎙</span>}
              title="Talk time"
            />
            {speakersError ? (
              <QueryErrorNotice
                message={(speakersError as Error).message}
                onRetry={() => refetchSpeakers()}
              />
            ) : (
              <SpeakerBreakdown speakers={speakerStats} isLoading={speakersLoading} />
            )}
          </div>

          {/* Topic trends — derived from topTopics in GET /api/analytics */}
          <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface-1)] p-5">
            <SectionHeader
              icon={<span className="text-sm">#</span>}
              title="Common topics"
            />
            <TopicTrends
              topics={isLoading ? [] : topicTrends}
              isLoading={isLoading}
            />
          </div>
        </div>
      </div>
    </PageShell>
  );
}

/* ── helpers ──────────────────────────────────────────────────────────────── */

function SectionHeader({
  icon,
  title,
}: {
  icon: React.ReactNode;
  title: string;
}) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <span className="text-[var(--ink-3)]">{icon}</span>
      <h3 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-2)]">
        {title}
      </h3>
    </div>
  );
}
