'use client';

/**
 * V2 Calendar page.
 *
 * Route: /v2/calendar
 * Design target: redesign/mockups/v2-calendar.html (desktop)
 *                redesign/mockups/v2-mobile-calendar.html (mobile)
 *
 * Data: GET /api/calendar  → { accounts, events: ApiCalendarEvent[] }
 *
 * Shape transform: ApiCalendarEvent → CalendarEvent
 *  - `startTime` → `startAt`
 *  - `endTime`   → `endAt`
 *  - `platform`  → mapped from raw string to MeetingPlatform union
 *  - `isScheduled` / `autoScheduled` → `autoRecord`
 *  - attendees not included in calendar API — provide empty array
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useMemo, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Video } from 'lucide-react';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { EmptyState } from '@/components/v2/empty-state';
import { Button } from '@/components/ui/v2/button';
import { SendNotetakerModal } from '@/components/v2/send-notetaker-modal';
import { useV2UserContext } from '@/components/v2/UserContext';
import {
  CalendarHeader,
  MonthGrid,
  WeekView,
  EventDetailSheet,
  MobileCalendar,
  type CalendarEvent,
  type CalendarView,
} from '@/components/v2/calendar';
import type { MeetingStatus, MeetingPlatform } from '@/components/v2/calendar/types';

/* ── API response shape (from GET /api/calendar) ────────────────────────── */

interface ApiCalendarEvent {
  id: string;
  calendarAccountId: string;
  title: string;
  startTime: string;
  endTime?: string;
  meetingUrl?: string | null;
  platform?: string | null;
  attendees: number;
  isScheduled: boolean;
  autoScheduled?: boolean;
  scheduledMeetingId?: string;
}

interface CalendarApiResponse {
  accounts: unknown[];
  events: ApiCalendarEvent[];
}

/* ── Transform helper ───────────────────────────────────────────────────── */

function toPlatform(raw: string | null | undefined): MeetingPlatform | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  if (lower.includes('google') || lower === 'gmeet' || lower === 'google-meet') return 'google_meet';
  if (lower === 'zoom') return 'zoom';
  if (lower.includes('teams') || lower === 'microsoft') return 'teams';
  return 'other';
}

function toMeetingStatus(ev: ApiCalendarEvent, now: Date): MeetingStatus {
  const start = new Date(ev.startTime);
  const end = ev.endTime ? new Date(ev.endTime) : null;
  if (end && now > end) return 'completed';
  if (now >= start && (!end || now <= end)) return 'live';
  return 'scheduled';
}

function toCalendarEvent(ev: ApiCalendarEvent, now: Date): CalendarEvent {
  return {
    id: ev.id,
    title: ev.title,
    startAt: ev.startTime,
    endAt: ev.endTime ?? ev.startTime,
    status: toMeetingStatus(ev, now),
    platform: toPlatform(ev.platform),
    meetingUrl: ev.meetingUrl ?? undefined,
    // Attendee details not returned by the calendar API; count is available but not names/emails.
    attendees: [],
    autoRecord: ev.isScheduled || ev.autoScheduled,
  };
}

/* ── Label helpers ────────────────────────────────────────────────────────── */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function monthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month]} ${year}`;
}

function weekLabel(anchor: Date): string {
  const sun = new Date(anchor);
  sun.setDate(anchor.getDate() - anchor.getDay());
  const sat = new Date(sun);
  sat.setDate(sun.getDate() + 6);
  if (sun.getMonth() === sat.getMonth()) {
    return `${MONTH_NAMES[sun.getMonth()]} ${sun.getDate()} – ${sat.getDate()}, ${sat.getFullYear()}`;
  }
  return `${MONTH_NAMES[sun.getMonth()]} ${sun.getDate()} – ${MONTH_NAMES[sat.getMonth()]} ${sat.getDate()}, ${sat.getFullYear()}`;
}

function dayLabel(date: Date): string {
  return date.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/* ── empty state check ────────────────────────────────────────────────────── */

function hasEventsInMonth(events: CalendarEvent[], year: number, month: number): boolean {
  return events.some((ev) => {
    const d = new Date(ev.startAt);
    return d.getFullYear() === year && d.getMonth() === month;
  });
}

/* ── page component ───────────────────────────────────────────────────────── */

export default function CalendarPage() {
  const userCtx = useV2UserContext();

  const now = useMemo(() => new Date(), []);

  const { data: calendarData, isLoading, error } = useQuery<CalendarApiResponse>({
    queryKey: ['calendar-events'],
    queryFn: async () => {
      const res = await spreixFetch('/api/calendar');
      if (!res.ok) throw new Error('Failed to fetch calendar');
      return res.json();
    },
    enabled: userCtx.isLoaded,
    staleTime: 60_000,
  });

  const events = useMemo<CalendarEvent[]>(
    () => (calendarData?.events ?? []).map((ev) => toCalendarEvent(ev, now)),
    [calendarData, now],
  );

  /* view state */
  const [view, setView] = useState<CalendarView>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(new Date());

  /* sheet state */
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  /* mobile selected date */
  const [mobileDate, setMobileDate] = useState<Date>(new Date());

  /* notetaker modal */
  const [notetakerOpen, setNotetakerOpen] = useState(false);

  /* ── navigation ─────────────────────────────────────────────────────────── */

  const handlePrev = useCallback(() => {
    setAnchorDate((prev) => {
      const d = new Date(prev);
      if (view === 'month') {
        d.setMonth(d.getMonth() - 1);
      } else if (view === 'week') {
        d.setDate(d.getDate() - 7);
      } else {
        d.setDate(d.getDate() - 1);
      }
      return d;
    });
  }, [view]);

  const handleNext = useCallback(() => {
    setAnchorDate((prev) => {
      const d = new Date(prev);
      if (view === 'month') {
        d.setMonth(d.getMonth() + 1);
      } else if (view === 'week') {
        d.setDate(d.getDate() + 7);
      } else {
        d.setDate(d.getDate() + 1);
      }
      return d;
    });
  }, [view]);

  const handleToday = useCallback(() => {
    setAnchorDate(new Date());
  }, []);

  /* ── event detail ────────────────────────────────────────────────────────── */

  const handleSelectEvent = useCallback((ev: CalendarEvent) => {
    setSelectedEvent(ev);
    setSheetOpen(true);
  }, []);

  /* ── derived ──────────────────────────────────────────────────────────────── */

  const headerLabel = useMemo(() => {
    if (view === 'month') return monthLabel(anchorDate.getFullYear(), anchorDate.getMonth());
    if (view === 'week') return weekLabel(anchorDate);
    return dayLabel(anchorDate);
  }, [view, anchorDate]);

  const isEmpty = !isLoading && !hasEventsInMonth(events, anchorDate.getFullYear(), anchorDate.getMonth());

  /* ── auth guard ──────────────────────────────────────────────────────────── */

  if (!userCtx.isLoaded) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Calendar"
        title="Loading…"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  const userName = userCtx.name || userCtx.email || '';

  /* ── render ──────────────────────────────────────────────────────────────── */

  return (
    <>
      <PageShell
        user={{
          name: userName,
          email: userCtx.email ?? '',
          avatarUrl: userCtx.imageUrl || undefined,
          onSettings: () => {},
        }}
        eyebrow={MONTH_NAMES[anchorDate.getMonth()] + ' ' + anchorDate.getFullYear()}
        title="Calendar"
        topbarActions={
          <Button
            variant="accent"
            size="sm"
            className="gap-1.5"
            onClick={() => setNotetakerOpen(true)}
          >
            <Video className="h-3.5 w-3.5" />
            Send notetaker
          </Button>
        }
      >
        {/* ── Mobile view (< md) ─────────────────────────────────────────── */}
        <div className="md:hidden pb-24">
          {isLoading ? (
            <PageSkeleton />
          ) : error ? (
            <EmptyState
              icon={CalendarDays}
              title="Failed to load calendar"
              description="Could not fetch your calendar events. Please try again."
            />
          ) : (
            <MobileCalendar
              selectedDate={mobileDate}
              events={events}
              onSelectDate={setMobileDate}
              onSelectEvent={handleSelectEvent}
            />
          )}
        </div>

        {/* ── Desktop view (≥ md) ────────────────────────────────────────── */}
        <div className="hidden md:block pb-10">
          {isLoading ? (
            <PageSkeleton />
          ) : error ? (
            <EmptyState
              icon={CalendarDays}
              title="Failed to load calendar"
              description="Could not fetch your calendar events. Check your calendar connection in Settings."
            />
          ) : (
            <>
              <CalendarHeader
                view={view}
                onViewChange={setView}
                label={headerLabel}
                onPrev={handlePrev}
                onNext={handleNext}
                onToday={handleToday}
              />

              {isEmpty && view === 'month' ? (
                <EmptyState
                  icon={CalendarDays}
                  title="No meetings this month"
                  description="Your calendar is clear. Meetings you're invited to will appear here."
                />
              ) : view === 'month' ? (
                <MonthGrid
                  year={anchorDate.getFullYear()}
                  month={anchorDate.getMonth()}
                  events={events}
                  onSelectDay={(date) => {
                    setAnchorDate(date);
                    setView('day');
                  }}
                  onSelectEvent={handleSelectEvent}
                />
              ) : view === 'week' ? (
                <WeekView
                  anchorDate={anchorDate}
                  events={events}
                  onSelectEvent={handleSelectEvent}
                />
              ) : (
                /* Day view: reuse WeekView constrained to a single day */
                <WeekView
                  anchorDate={anchorDate}
                  events={events.filter((ev) => {
                    const d = new Date(ev.startAt);
                    return (
                      d.getFullYear() === anchorDate.getFullYear() &&
                      d.getMonth() === anchorDate.getMonth() &&
                      d.getDate() === anchorDate.getDate()
                    );
                  })}
                  onSelectEvent={handleSelectEvent}
                />
              )}
            </>
          )}
        </div>
      </PageShell>

      {/* Event detail sheet */}
      <EventDetailSheet
        event={selectedEvent}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />

      {/* Send notetaker modal */}
      <SendNotetakerModal open={notetakerOpen} onOpenChange={setNotetakerOpen} />
    </>
  );
}
