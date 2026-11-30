'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Recording, PaginatedResponse } from '@/types';
import { ApiClientError, isNotFoundError } from '@/lib/api-client';

const API_BASE = '/api';

// Dashboard stats
export interface DashboardStats {
  totalRecordings: number;
  totalMinutes: number;
  liveRecordings: number;
  scheduledToday: number;
  storageUsed: number;
  recentRecordings: (Recording & { hasAnalysis: boolean })[];
}

export function useDashboardStats(options?: { enabled?: boolean }) {
  return useQuery<DashboardStats>({
    queryKey: ['dashboardStats'],
    queryFn: async () => {
      const res = await spreixFetch(`${API_BASE}/stats/dashboard`);
      if (!res.ok) throw new Error('Failed to fetch stats');
      return res.json();
    },
    enabled: options?.enabled ?? true,
    staleTime: 60000,
    refetchInterval: false,
  });
}

// Recordings list
export function useRecordings(params?: {
  page?: number;
  pageSize?: number;
  status?: string;
}) {
  return useQuery<PaginatedResponse<Recording>>({
    queryKey: ['recordings', params],
    queryFn: async () => {
      const searchParams = new URLSearchParams();
      if (params?.page) searchParams.set('page', String(params.page));
      if (params?.pageSize) searchParams.set('pageSize', String(params.pageSize));
      if (params?.status) searchParams.set('status', params.status);

      const res = await spreixFetch(`${API_BASE}/recordings?${searchParams}`);
      if (!res.ok) throw new Error('Failed to fetch recordings');
      const json = await res.json();
      // Normalize API response (which uses { data, meta }) to flat PaginatedResponse shape
      return {
        data: json.data ?? [],
        total: json.meta?.total ?? 0,
        page: json.meta?.page ?? 1,
        pageSize: json.meta?.limit ?? params?.pageSize ?? 20,
        hasMore: json.meta?.hasMore ?? false,
      };
    },
    staleTime: 30000, // Consider data fresh for 30 seconds
    refetchInterval: (query) => {
      const data = query.state.data;
      // Only poll when there are live recordings (status === 'recording')
      const hasLiveRecordings = data?.data?.some(
        (recording) => recording.status === 'recording'
      );
      return hasLiveRecordings ? 5000 : false; // Poll every 5s if live recordings exist, otherwise don't poll
    },
    refetchIntervalInBackground: false, // Stop polling when tab is inactive
  });
}

// Live recordings only
export function useLiveRecordings() {
  return useQuery<Recording[]>({
    queryKey: ['recordings', 'live'],
    queryFn: async () => {
      const res = await spreixFetch(`${API_BASE}/recordings?status=recording`);
      if (!res.ok) throw new Error('Failed to fetch live recordings');
      const data = await res.json();
      return data.data || [];
    },
    staleTime: 10000, // Consider data fresh for 10 seconds
    refetchInterval: (query) => {
      const data = query.state.data;
      // Only poll when there are live recordings
      return data && data.length > 0 ? 5000 : false; // Poll every 5s if live recordings exist
    },
    refetchIntervalInBackground: false, // Stop polling when tab is inactive
  });
}

// Single recording
export function useRecording(id: string) {
  return useQuery<Recording>({
    queryKey: ['recording', id],
    queryFn: async () => {
      const url = `${API_BASE}/recordings/${id}`;
      const res = await spreixFetch(url);
      if (!res.ok) {
        // Keep the status so pages can tell "not found" from "failed".
        throw new ApiClientError('Could not load this recording', res.status, null, url);
      }
      return res.json();
    },
    enabled: !!id,
    // A missing recording will not appear on retry.
    retry: (failureCount, error) => !isNotFoundError(error) && failureCount < 1,
    staleTime: 5000, // Consider data stale after 5s
    refetchInterval: (query) => {
      const data = query.state.data;
      // Only poll for active recordings (recording or processing status)
      const isActive = data?.status === 'recording' || data?.status === 'processing';
      return isActive ? 10000 : false; // Poll every 10s if active, otherwise don't poll
    },
    refetchIntervalInBackground: false, // Stop polling when tab is inactive
  });
}

// Recording visual pipeline artifacts (frames + speaker segments)
export interface VisualFrameData {
  id: string;
  tMs: number;
  imageKey: string;
  url: string | null;
  source: string;
  phash: string | null;
  caption: string | null;
  entities?: unknown;
  createdAt: string;
}

export interface SpeakerSegmentData {
  id: string;
  startMs: number;
  endMs: number;
  displayName: string;
  source: string;
}

export function useRecordingVisuals(id: string) {
  return useQuery<{
    visuals: VisualFrameData[];
    speakerSegments: SpeakerSegmentData[];
  }>({
    queryKey: ['recording-visuals', id],
    queryFn: async () => {
      const res = await spreixFetch(`${API_BASE}/recordings/${id}/visuals`);
      if (!res.ok) throw new Error('Failed to fetch recording visuals');
      const json = await res.json();
      return json.data as {
        visuals: VisualFrameData[];
        speakerSegments: SpeakerSegmentData[];
      };
    },
    enabled: !!id,
    staleTime: 60_000, // Signed URLs are valid for 1h — no need to poll
  });
}

// Talk-time analytics (roadmap P4 · W1 item 3)
export interface TalkTimeSpeaker {
  speakerLabel: string;
  displayName: string;
  seconds: number;
  percent: number;
}

export interface TalkTimeData {
  totalSeconds: number;
  speakers: TalkTimeSpeaker[];
}

export function useTalkTime(id: string) {
  return useQuery<TalkTimeData>({
    queryKey: ['recording-talk-time', id],
    queryFn: async () => {
      const res = await spreixFetch(`${API_BASE}/recordings/${id}/talk-time`);
      if (!res.ok) throw new Error('Failed to fetch talk-time');
      return res.json();
    },
    enabled: !!id,
    staleTime: 60_000, // Derived from transcript segments — doesn't change after analysis completes
  });
}

// Session
export interface SessionData {
  session: { userId: string; email?: string; isDemo: boolean } | null;
}

export function useSession() {
  return useQuery<SessionData>({
    queryKey: ['auth-session'],
    queryFn: async () => {
      const res = await spreixFetch(`${API_BASE}/auth/session`);
      if (!res.ok) throw new Error('Failed to fetch session');
      return res.json();
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

// Delete recording mutation
export function useDeleteRecording() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (recordingId: string) => {
      const res = await spreixFetch(`${API_BASE}/recordings/${recordingId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        throw data;
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recordings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    },
  });
}

// Rerun analysis mutation
export function useRerunAnalysis() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (recordingId: string) => {
      const res = await spreixFetch(`${API_BASE}/recordings/${recordingId}/rerun-analysis`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Failed to restart analysis');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recordings'] });
    },
  });
}

// Join meeting mutation
export function useJoinMeeting() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { meetingUrl: string; botName?: string }) => {
      const res = await spreixFetch(`${API_BASE}/meetings/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to join meeting');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recordings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    },
  });
}

// Bot health
export interface BotHealthResponse {
  frontend: {
    status: 'healthy';
    timestamp: string;
  };
  meetingBot: {
    status: 'healthy' | 'unhealthy' | 'unreachable';
    timestamp?: string;
    uptime?: number;
    isBusy?: boolean;
    error?: string;
  };
}

export function useBotHealth(hasActiveRecordings?: boolean) {
  return useQuery<BotHealthResponse>({
    queryKey: ['botHealth'],
    queryFn: async () => {
      const res = await spreixFetch(`${API_BASE}/bot/health`);
      if (!res.ok) throw new Error('Failed to fetch bot health');
      return res.json();
    },
    staleTime: hasActiveRecordings ? 10000 : 60000, // 10s when active recordings, 60s otherwise
    refetchInterval: () => {
      if (hasActiveRecordings) {
        return process.env.NODE_ENV === 'production' ? 30000 : 120000; // 30s in prod, 2min in dev
      }
      // Reduce frequency when no active recordings
      return process.env.NODE_ENV === 'production' ? 120000 : 300000; // 2min in prod, 5min in dev
    },
  });
}

// Active recordings status
export interface ActiveRecording {
  id: string;
  meetingUrl: string | null;
  platform: string | null;
  botName: string;
  status: string;
  startedAt: string | null;
  durationSeconds: number | null;
  lastStatusUpdate: string | null;
}

export interface BotStatusResponse {
  activeRecordings: ActiveRecording[];
  totalActive: number;
  timestamp: string;
}

export function useBotStatus() {
  return useQuery<BotStatusResponse>({
    queryKey: ['botStatus'],
    queryFn: async () => {
      const res = await spreixFetch(`${API_BASE}/bot/status`);
      if (!res.ok) throw new Error('Failed to fetch bot status');
      return res.json();
    },
    staleTime: 5000, // 5 seconds
    refetchInterval: process.env.NODE_ENV === 'production' ? 10000 : 120000, // 10s in prod, 2min in dev
  });
}

// Bot logs
export interface BotLogEntry {
  id: string;
  recordingId: string | null;
  correlationId: string | null;
  level: string;
  category: string | null;
  subCategory: string | null;
  message: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface BotLogsResponse {
  logs: BotLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export function useBotLogs(params?: {
  recordingId?: string;
  level?: string;
  page?: number;
  pageSize?: number;
}) {
  return useQuery<BotLogsResponse>({
    queryKey: ['botLogs', params],
    queryFn: async () => {
      const searchParams = new URLSearchParams();
      if (params?.recordingId) searchParams.set('recordingId', params.recordingId);
      if (params?.level) searchParams.set('level', params.level);
      if (params?.page) searchParams.set('page', String(params.page));
      if (params?.pageSize) searchParams.set('pageSize', String(params.pageSize));

      const res = await spreixFetch(`${API_BASE}/bot/logs?${searchParams}`);
      if (!res.ok) throw new Error('Failed to fetch bot logs');
      return res.json();
    },
    staleTime: 5000,
  });
}
