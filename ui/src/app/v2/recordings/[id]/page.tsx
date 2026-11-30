'use client';

/**
 * V2 Recording Detail page — Slice 1
 *
 * Route: /v2/recordings/[id]
 *
 * Layout (desktop):
 *   Left/main column:  MediaPlayer → SpeakerTimeline → InsightsPanel (recap, decisions, risks, etc.)
 *   Right column:      AskCard → RecordingTabs (Actions | Transcript | Threads)
 *
 * Layout (mobile):
 *   MediaPlayer (full width) → metadata → RecordingTabs below
 *
 * All data-fetching reuses the existing hooks and server actions.
 * All 7 modals from the v4 page are preserved behind trigger buttons — their
 * internal content is NOT redesigned in this slice.
 */

import { isLocal } from '@/lib/local';
import { LocalReadAloud } from '@/local/LocalReadAloud';
import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useRef, useCallback, useMemo, useEffect, useEffectEvent } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Loader2, AlertCircle, MessageCircle, Scissors, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

// Existing data hooks / actions
import { useRecording, useRecordingVisuals, useTalkTime } from '@/hooks/use-recordings';
import { retryAnalysis } from '@/app/actions/analysis';
import {
  getAgents,
  generateDocument,
  getGeneratedDocuments,
  suggestBestAgent,
} from '@/app/actions/agents';
import { useAuth } from '@/hooks/use-auth';
import { showError, showSuccess } from '@/lib/errors/client';
import { parseStartSeconds } from '@/lib/search/passages';
import { useCitationJump } from '@/components/grounding/use-citation-jump';
import { isNotFoundError } from '@/lib/api-client';
import type { ErrorCode } from '@/lib/errors/codes';
import { ErrorBoundary } from '@/components/error-boundary';
import { markLineEdited } from '@/lib/source-quote';

// V2 chassis
import { PageShell } from '@/components/v2/page-shell';
import { useV2UserContext } from '@/components/v2/UserContext';

// V2 recording-specific components
import {
  RecordingHeader,
  MediaPlayer,
  SpeakerTimeline,
  InsightsPanel,
  ActionItemsPanel,
  TranscriptPanel,
  RecordingTabs,
  RecordingThreadsPanel,
  AskCard,
  ClipDialog,
  InsightsPanelSkeleton,
  ActionItemsPanelSkeleton,
  TranscriptPanelSkeleton,
  speakerColor,
} from '@/components/v2/recording';
import type { RecordingTab, TranscriptLine } from '@/components/v2/recording';
import { normalizeChapters, normalizeKeyTopics, type HighlightLike } from '@/components/v2/recording/recap-helpers';
import { Filmstrip, type VisualFrame } from '@/components/v2/recording/Filmstrip';
import { TalkTimeBar } from '@/components/v2/recording/TalkTimeBar';
import { ConsentNoticeCard } from '@/components/v2/recording/ConsentNoticeCard';
import { BotFailureNotice } from '@/components/v2/recording/BotFailureNotice';
import { EndReasonNotice } from '@/components/v2/recording/EndReasonNotice';
import { RecapDeliveryCard } from '@/components/v2/recording/RecapDeliveryCard';
import StepProgress from '@/components/analysis/StepProgress';

// Existing types
import type { Task, Insight, Entity } from '@/components/recordings/types';
import type { TaskData } from '@/components/projects/TaskDetailModal';
import type { SaveItemData } from '@/components/projects/SaveToProjectModal';
import { Agent, GeneratedDocument } from '@/types/prisma-enums';

// Skeleton
import { Skeleton } from '@/components/ui/skeleton';

// ── Dynamically-imported modals (existing v4 modal content, unchanged) ────────
const ChatPanelV2 = dynamic(
  () => import('@/components/v2/recording/ChatPanelV2').then((m) => ({ default: m.ChatPanelV2 })),
  { loading: () => <Skeleton className="h-64 w-full" /> }
);
const SaveToProjectModal = dynamic(
  () =>
    import('@/components/projects/SaveToProjectModal').then((m) => ({
      default: m.SaveToProjectModal,
    })),
  { loading: () => <Skeleton className="h-96 w-full" /> }
);
const TaskDetailModal = dynamic(
  () =>
    import('@/components/projects/TaskDetailModal').then((m) => ({
      default: m.TaskDetailModal,
    })),
  { loading: () => <Skeleton className="h-96 w-full" /> }
);
const BulkAssignModal = dynamic(
  () =>
    import('@/components/projects/BulkAssignModal').then((m) => ({
      default: m.BulkAssignModal,
    })),
  { loading: () => <Skeleton className="h-96 w-full" /> }
);
const AssignToProjectModal = dynamic(
  () =>
    import('@/components/recordings/AssignToProjectModal').then((m) => ({
      default: m.AssignToProjectModal,
    })),
  { loading: () => <Skeleton className="h-96 w-full" /> }
);
const PushToProviderModal = dynamic(
  () => import('@/components/modals/push-to-provider-modal'),
  { loading: () => <Skeleton className="h-96 w-full" /> }
);
const ShareDialog = dynamic(
  () =>
    import('@/components/v2/library/ShareDialog').then((m) => ({
      default: m.ShareDialog,
    })),
  { loading: () => <Skeleton className="h-64 w-full" /> }
);
const PushDialog = dynamic(
  () =>
    import('@/components/v2/recordings/PushDialog').then((m) => ({
      default: m.PushDialog,
    })),
  { loading: () => <Skeleton className="h-64 w-full" /> }
);
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Trash2 } from 'lucide-react';

// ── Local type shims ─────────────────────────────────────────────────────────

/** Analyses in these states are finished, so there is no progress left to poll. */
const ANALYSIS_FINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);

interface SaveModalState {
  isOpen: boolean;
  itemType: 'task' | 'insight' | 'highlight';
  itemId: string;
  itemTitle: string;
  itemDescription?: string;
  initialPriority?: string;
  initialDueDate?: string;
  meetingContext?: { meetingTitle: string; timestamp?: number };
}

interface AnalysisWithRelations {
  /** Needed by the step-progress poll (/api/analyses/[id]/progress). */
  id?: string;
  status?: string;
  tasks?: Task[];
  insights?: Insight[];
  summary?: { executiveSummary?: string; keyTopics?: unknown };
  /** Chapters (contract C5), in meeting order. */
  importantSegments?: unknown;
  highlights?: HighlightLike[];
  entities?: Entity[];
  participants?: Array<{
    id: string;
    name?: string;
    displayName?: string;
    email?: string;
    role?: string;
    speakingTime?: number;
  }>;
  speakers?: Array<{
    id: string;
    userRenamedTo?: string;
    inferredName?: string;
    speakerLabel?: string;
    speakingTimeSeconds?: number;
  }>;
  transcript?: {
    fullText?: string;
    segments?: Array<{
      id: string;
      speakerId?: string;
      text: string;
      editedText?: string | null;
      startTime: number;
      endTime?: number | null;
    }>;
  };
}

interface RecordingWithProject {
  project?: { id: string; name: string; color?: string | null } | null;
  projectId?: string | null;
  participantRecords?: Array<{ id: string; name?: string; email?: string }>;
}

// ── Exports ──────────────────────────────────────────────────────────────────

export default function V2RecordingDetailPage() {
  return (
    <ErrorBoundary>
      <V2RecordingDetailContent />
    </ErrorBoundary>
  );
}

// ── Main implementation ───────────────────────────────────────────────────────

function V2RecordingDetailContent() {
  const { id } = useParams();
  const router = useRouter();
  const recordingId = typeof id === 'string' ? id : '';
  const v2User = useV2UserContext();
  // `?t=<seconds>` — search results (⌘K passages, screen moments) open the
  // meeting at the moment they matched.
  const searchParams = useSearchParams();
  const startAtSeconds = parseStartSeconds(searchParams.get('t'));
  // `?seg=<segmentId>` (a citation link) marks that transcript line as cited.
  // A source clicked in the chat panel does the same without leaving the page.
  const linkedSegmentId = searchParams.get('seg');

  // Data
  const { data: recording, isLoading, error, refetch } = useRecording(recordingId);
  const { data: visualsData } = useRecordingVisuals(recordingId ?? '');
  const { data: talkTimeData } = useTalkTime(recordingId);

  // Modal states
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showPushModal, setShowPushModal] = useState(false);
  const [showBulkAssignModal, setShowBulkAssignModal] = useState(false);
  const [showAssignProjectModal, setShowAssignProjectModal] = useState(false);
  const [saveModal, setSaveModal] = useState<SaveModalState>({
    isOpen: false,
    itemType: 'task',
    itemId: '',
    itemTitle: '',
  });
  const [taskDetailModal, setTaskDetailModal] = useState<{
    isOpen: boolean;
    task: TaskData | null;
  }>({ isOpen: false, task: null });
  const [pushModal, setPushModal] = useState<{
    isOpen: boolean;
    item: {
      type: 'task' | 'insight' | 'highlight';
      id: string;
      title: string;
      description?: string;
      recordingId: string;
    } | null;
  }>({ isOpen: false, item: null });

  // Agent state
  const [agents, setAgents] = useState<Agent[]>([]);
  const [generatedDocuments, setGeneratedDocuments] = useState<
    (GeneratedDocument & { agent: Agent })[]
  >([]);
  const [isGeneratingDoc, setIsGeneratingDoc] = useState<string | null>(null);
  const [suggestedAgentId, setSuggestedAgentId] = useState<string | null>(null);
  const [isSuggesting, setIsSuggesting] = useState(false);

  // Video state
  const videoRef = useRef<HTMLVideoElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const activeSegmentRef = useRef<HTMLDivElement>(null);
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);
  const [activeFrameId, setActiveFrameId] = useState<string | null>(null);
  const [isAutoScrollEnabled, setIsAutoScrollEnabled] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [isRefreshingUrl, setIsRefreshingUrl] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  const videoRetryCount = useRef(0);

  // Tabs
  // A citation link (?seg=) opens on the transcript, where its line is.
  const [activeTab, setActiveTab] = useState<RecordingTab>(linkedSegmentId ? 'transcript' : 'actions');
  const [chatPrefill, setChatPrefill] = useState<string | undefined>(undefined);

  // Transcript expand/collapse (UX fix: the rail is too small to read a full
  // transcript in). Expanded renders the same TranscriptPanel full-width in
  // the main column instead — see the layout below.
  const [isTranscriptExpanded, setIsTranscriptExpanded] = useState(false);

  // Transcript corrections saved in this session, keyed by segment id (H4).
  const [localEdits, setLocalEdits] = useState<Record<string, string>>({});

  // Clip composer (H3)
  const [clipDialog, setClipDialog] = useState<{
    isOpen: boolean;
    startMs: number;
    endMs: number;
    title: string;
  }>({ isOpen: false, startMs: 0, endMs: 30_000, title: '' });

  // Real session user. This used to be DEMO_USER_ID, which meant every
  // logged-in customer saw the demo account's agent suggestions and project
  // context, and the React Query cache key was identical for all of them.
  const { userId } = useAuth();
  const isLive = recording?.status === 'recording';

  // ── init video URL ──
  useEffect(() => {
    if (recording?.storageUrl || recording?.sourceUrl) {
      setVideoUrl(recording.storageUrl || recording.sourceUrl || null);
      setVideoError(null);
      videoRetryCount.current = 0;
    }
  }, [recording?.storageUrl, recording?.sourceUrl]);

  // ── elapsed time for live ──
  useEffect(() => {
    if (!recording?.startedAt) return;
    const startTime = new Date(recording.startedAt).getTime();
    const updateTime = () => setElapsedTime(Math.floor((Date.now() - startTime) / 1000));
    updateTime();
    if (!isLive) return;
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [recording?.startedAt, isLive]);

  // ── load agents + docs ──
  useEffect(() => {
    const fetchData = async () => {
      const agentsRes = await getAgents();
      if (agentsRes.success && agentsRes.data) setAgents(agentsRes.data);
      if (recordingId) {
        const docsRes = await getGeneratedDocuments(recordingId);
        if (docsRes.success && docsRes.data)
          setGeneratedDocuments(
            docsRes.data as (GeneratedDocument & { agent: Agent })[]
          );
      }
    };
    fetchData();
  }, [recordingId]);

  // ── suggest agent ──
  // An Effect Event: it reads the current suggestion state as a guard, but
  // only agents arriving or a new recording should trigger it (re-running on
  // isSuggesting would loop on a failed suggestion).
  const suggestAgent = useEffectEvent(async () => {
    if (agents.length > 0 && !suggestedAgentId && !isSuggesting) {
      setIsSuggesting(true);
      const res = await suggestBestAgent(recordingId);
      if (res.success && res.agentId) setSuggestedAgentId(res.agentId);
      setIsSuggesting(false);
    }
  });
  useEffect(() => {
    void suggestAgent();
  }, [agents.length, recordingId]);

  // ── video error handling ──
  const handleVideoError = useCallback(async () => {
    const maxRetries = 2;
    if (videoRetryCount.current >= maxRetries) {
      setVideoError('Unable to load video. The recording may be unavailable or corrupted.');
      return;
    }
    videoRetryCount.current += 1;
    setIsRefreshingUrl(true);
    setVideoError(null);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/refresh-url`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to refresh video URL');
      const data = await res.json();
      const signedUrl = data.data?.signedUrl || data.signedUrl;
      if (signedUrl) {
        setVideoUrl(signedUrl);
        videoRef.current?.load();
      }
    } catch (err) {
      setVideoError('Failed to refresh video URL.');
    } finally {
      setIsRefreshingUrl(false);
    }
  }, [recordingId]);

  const handleManualRetryVideo = useCallback(() => {
    videoRetryCount.current = 0;
    setVideoError(null);
    handleVideoError();
  }, [handleVideoError]);

  const handleVideoErrorEvent = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const video = e.currentTarget;
      if (video.error?.code === 2 || video.error?.code === 4) handleVideoError();
      else if (video.error?.code === 3)
        setVideoError('This video format is not supported by your browser.');
    },
    [handleVideoError]
  );

  const handleVideoLoadedMetadata = useCallback(
    async (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const video = e.currentTarget;
      // Display only: the stored duration is server-owned (it is what meeting
      // time is billed on), so the player no longer writes it back.
      const applyDuration = async (dur: number) => {
        setVideoDuration(Math.floor(dur));
      };
      if (video.duration && isFinite(video.duration)) {
        if (startAtSeconds !== null) video.currentTime = Math.min(startAtSeconds, video.duration);
        await applyDuration(video.duration);
      } else {
        const savedTime = startAtSeconds ?? video.currentTime;
        const onSeeked = async () => {
          video.removeEventListener('seeked', onSeeked);
          if (video.duration && isFinite(video.duration))
            await applyDuration(video.duration);
          video.currentTime = savedTime;
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = 1e10;
      }
    },
    [startAtSeconds]
  );

  const handleTimestampClick = useCallback((timestamp: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = timestamp;
      void videoRef.current.play()?.catch(() => undefined);
    }
  }, []);

  // Auto-scroll to active segment
  useEffect(() => {
    if (activeSegmentId && isAutoScrollEnabled && activeSegmentRef.current) {
      activeSegmentRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [activeSegmentId, isAutoScrollEnabled]);

  // Esc collapses the expanded transcript reading surface.
  useEffect(() => {
    if (!isTranscriptExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsTranscriptExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTranscriptExpanded]);

  // ── derived analysis data ──
  const analysis = recording?.analyses?.[0] as AnalysisWithRelations | undefined;

  // Keep polling while the ANALYSIS is unfinished. useRecording's own
  // refetchInterval stops as soon as recording.status is 'completed', but the
  // analysis keeps running for minutes after that — so without this the page
  // loaded mid-analysis would sit on stale data: the step progress would reach
  // 100% while the recap, action items and insights stayed empty, until a
  // manual reload.
  const analysisInFlight =
    !!analysis?.id && !!analysis.status && !ANALYSIS_FINAL_STATUSES.has(analysis.status);
  useEffect(() => {
    if (!analysisInFlight) return;
    const id = setInterval(() => {
      void refetch();
    }, 10_000);
    return () => clearInterval(id);
  }, [analysisInFlight, refetch]);

  const speakers = useMemo(() => analysis?.speakers ?? [], [analysis]);

  const speakerMap = useMemo(
    () =>
      speakers.reduce<Record<string, string>>((map, spk) => {
        map[spk.id] = spk.userRenamedTo || spk.inferredName || spk.speakerLabel || 'Unknown';
        return map;
      }, {}),
    [speakers]
  );

  const transcript = useMemo<TranscriptLine[]>(() => {
    const fullText = analysis?.transcript?.fullText;
    const segments = analysis?.transcript?.segments ?? [];
    if (segments.length > 0) {
      return segments.map((seg) => {
        // Corrections made in this session take precedence over the fetched
        // row until the query refetches (roadmap 31 · H4).
        const localEdit = localEdits[seg.id];
        const edited = localEdit ?? seg.editedText ?? null;
        return {
          id: seg.id,
          speakerName: seg.speakerId ? speakerMap[seg.speakerId] || 'Unknown' : 'Unknown',
          text: edited ?? seg.text,
          startTime: seg.startTime,
          endTime: seg.endTime ?? null,
          isFinal: true,
          isEdited: edited != null,
        };
      });
    }
    if (fullText) {
      return fullText
        .split('\n')
        .filter((l) => l.trim())
        .map((line, i) => {
          const colon = line.indexOf(':');
          return {
            id: `parsed-${i}`,
            speakerName: colon > 0 ? line.substring(0, colon).trim() : '',
            text: colon > 0 ? line.substring(colon + 1).trim() : line.trim(),
            startTime: 0,
            isFinal: true,
          };
        });
    }
    return [];
  }, [analysis, speakerMap, localEdits]);

  // Land on a cited moment: seek the player (seconds, never ms), highlight the
  // transcript line and bring it into view. Works without media (nothing to
  // seek) and without the line loaded (nothing to highlight); it never throws.
  const handleJumpToMoment = useCallback(
    (seconds: number, segmentId: string | null) => {
      const video = videoRef.current;
      if (video && videoUrl) {
        video.currentTime = seconds;
        void video.play()?.catch(() => undefined);
      }
      const byId = segmentId ? transcript.find((line) => line.id === segmentId) : undefined;
      let line = byId;
      if (!line) {
        for (let i = transcript.length - 1; i >= 0; i--) {
          if (transcript[i].startTime <= seconds) {
            line = transcript[i];
            break;
          }
        }
      }
      if (line) setActiveSegmentId(line.id);
      setActiveTab('transcript');
      if (line) {
        const id = line.id;
        const scrollToLine = () =>
          document
            .querySelector(`[data-segment-id="${CSS.escape(id)}"]`)
            ?.scrollIntoView({ block: 'center' });
        // The Transcript tab mounts on this render; look for the row next frame.
        requestAnimationFrame(() => {
          scrollToLine();
          window.setTimeout(scrollToLine, 120);
        });
      }
    },
    [transcript, videoUrl]
  );

  // A source clicked in the chat panel, or a `?seg=` link: seek the player to the
  // moment, open the transcript on the cited line and mark it (use-citation-jump.ts).
  const closeChat = useCallback(() => setShowChat(false), []);
  const openTranscript = useCallback(() => setActiveTab('transcript'), []);
  const { onCitationClick: handleCitationClick, citedSegmentId, citeNonce } = useCitationJump({
    linkedSegmentId,
    transcript,
    seekTo: handleTimestampClick,
    openTranscript,
    closeChat,
  });

  // ── transcript sync ── (declared after `transcript`, which it reads)
  const handleVideoTimeUpdate = useCallback(() => {
    if (!videoRef.current || transcript.length === 0) return;
    const currentTime = videoRef.current.currentTime;
    let activeId: string | null = null;
    for (let i = transcript.length - 1; i >= 0; i--) {
      if (transcript[i].startTime <= currentTime) {
        activeId = transcript[i].id;
        break;
      }
    }
    setActiveSegmentId((prev) => (prev === activeId ? prev : activeId));

    // Highlight the most recent screen moment at the playhead.
    const visuals = visualsData?.visuals;
    if (visuals && visuals.length > 0) {
      const tMs = currentTime * 1000;
      let frame: VisualFrame | undefined;
      for (const v of visuals) {
        if (v.tMs <= tMs) frame = v;
        else break;
      }
      setActiveFrameId((prev) => (prev === (frame?.id ?? null) ? prev : frame?.id ?? null));
    }
    // transcript was missing here: a callback created before the transcript
    // loaded kept returning early, so the transcript never followed playback.
  }, [transcript, visualsData]);

  // A source quote is "verified" against the transcript as analysed. A line the
  // user corrected in this session is shown as edited straight away, without
  // waiting for the recording to refetch (spec 002 FR-007).
  const tasks = useMemo(
    () =>
      ((analysis?.tasks ?? []) as Task[]).map((t) =>
        t.sourceQuote ? { ...t, sourceQuote: markLineEdited(t.sourceQuote, localEdits) } : t
      ),
    [analysis, localEdits]
  );
  const insights = useMemo(
    () =>
      ((analysis?.insights ?? []) as Insight[]).map((i) =>
        i.sourceQuote ? { ...i, sourceQuote: markLineEdited(i.sourceQuote, localEdits) } : i
      ),
    [analysis, localEdits]
  );
  const summary = analysis?.summary?.executiveSummary ?? null;
  const entities = useMemo(
    () => (analysis?.entities ?? []) as Entity[],
    [analysis]
  );

  // Structure of the meeting (contract C5): chapters, key topics, highlights.
  const chapters = useMemo(() => normalizeChapters(analysis?.importantSegments), [analysis]);
  const keyTopics = useMemo(() => normalizeKeyTopics(analysis?.summary?.keyTopics), [analysis]);
  const highlights = useMemo(() => (analysis?.highlights ?? []) as HighlightLike[], [analysis]);
  const speakerBySegment = useMemo(() => {
    const map = new Map<string, string>();
    for (const line of transcript) map.set(line.id, line.speakerName);
    return map;
  }, [transcript]);
  const currentSeconds = useMemo(
    () => transcript.find((line) => line.id === activeSegmentId)?.startTime,
    [transcript, activeSegmentId]
  );

  // Speaker timeline entries
  const speakerTimelineEntries = useMemo(
    () =>
      speakers.map((spk, idx) => ({
        id: spk.id,
        name: spk.userRenamedTo || spk.inferredName || spk.speakerLabel || 'Speaker',
        speakingTimeSeconds: spk.speakingTimeSeconds ?? 0,
        color: speakerColor(idx),
      })),
    [speakers]
  );

  // Participants
  const participants = useMemo(() => {
    const ap = analysis?.participants;
    const pe = entities.filter((e: Entity) => e.type === 'person');
    const rp = (recording as unknown as RecordingWithProject)?.participantRecords;
    if (ap && ap.length > 0) return ap;
    if (pe.length > 0) return pe.map((e) => ({ name: e.name, id: e.id }));
    if (rp && rp.length > 0) return rp;
    return [];
  }, [analysis, entities, recording]);

  // ── handlers ──

  const handleRetry = useCallback(async () => {
    if (!recording?.id) return;
    // A rerun deletes every existing analysis for the recording
    // (lib/analysis-pipeline.ts), and the schema cascades from there — which
    // takes two USER-OWNED things with it that nothing regenerates:
    // transcript_segments.edited_text (hand-corrected transcript text) and
    // speakers.user_renamed_to (renamed speakers). "Overwrite existing results"
    // does not say that, so the loss is invisible until after the fact.
    // Preservation would need a snapshot table plus a join back onto segments
    // that the pipeline only re-creates minutes later, with no stable key —
    // so it is stated plainly and acknowledged explicitly instead.
    if (
      !confirm(
        'Retry analysis?\n\n' +
          'This permanently replaces the existing results, INCLUDING two things you created by hand:\n' +
          '• Transcript corrections — every edited transcript line\n' +
          '• Speaker renames — every speaker you gave a name to\n\n' +
          'These cannot be recovered. Continue?'
      )
    ) {
      return;
    }
    if (
      !confirm(
        'Last check — this cannot be undone.\n\nDelete your transcript corrections and speaker renames and re-run the analysis?'
      )
    ) {
      return;
    }
    try {
      setIsRetrying(true);
      const result = await retryAnalysis(recording.id);
      if (!result.success) {
        showError({ code: 'E3401' as ErrorCode, message: result.error || 'Retry failed' });
      } else {
        window.location.reload();
      }
    } finally {
      setIsRetrying(false);
    }
  }, [recording?.id]);

  const handleDeleteRecording = useCallback(async () => {
    if (!recordingId) return;
    setIsDeleting(true);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        showError({
          code: data.error?.code || ('E3101' as ErrorCode),
          message: data.error?.message || 'Failed to delete recording',
        });
        return;
      }
      showSuccess('Recording deleted successfully');
      router.push('/v2/library');
    } catch {
      showError({ code: 'E5001' as ErrorCode, message: 'Unexpected error while deleting' });
    } finally {
      setIsDeleting(false);
    }
  }, [recordingId, router]);

  const openSaveModal = useCallback(
    (
      itemType: 'task' | 'insight' | 'highlight',
      itemId: string,
      itemTitle: string,
      itemDescription?: string,
      initialPriority?: string,
      initialDueDate?: string,
      timestamp?: number
    ) => {
      setSaveModal({
        isOpen: true,
        itemType,
        itemId,
        itemTitle,
        itemDescription,
        initialPriority,
        initialDueDate,
        meetingContext: {
          meetingTitle: recording?.title || 'Untitled Meeting',
          timestamp,
        },
      });
    },
    [recording?.title]
  );

  const handleSaveToProject = useCallback(
    async (data: SaveItemData) => {
      const payload = {
        recordingId,
        projectId: data.projectId,
        workstreamId: data.workstreamId,
        itemType: saveModal.itemType,
        ...(saveModal.itemType === 'task' ? { sourceTaskId: saveModal.itemId } : {}),
        ...(saveModal.itemType === 'insight' ? { sourceInsightId: saveModal.itemId } : {}),
        ...(saveModal.itemType === 'highlight' ? { sourceHighlightId: saveModal.itemId } : {}),
        userTitle: data.userTitle,
        userNotes: data.userNotes,
        userPriority: data.userPriority,
        userDueDate: data.userDueDate,
        userStatus: data.userStatus,
      };
      const res = await spreixFetch('/api/saved-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json();
        showError({
          code: d.error?.code || ('E3901' as ErrorCode),
          message: d.error?.message || d.error || 'Failed to save item',
        });
      }
    },
    [recordingId, saveModal.itemType, saveModal.itemId]
  );

  const openTaskDetail = useCallback(
    (task: Task) => {
      setTaskDetailModal({
        isOpen: true,
        task: {
          ...task,
          status: 'pending',
          meetingTitle: recording?.title || 'Untitled Meeting',
          recordingId,
        },
      });
    },
    [recording?.title, recordingId]
  );

  const handlePushToExternal = useCallback(
    async (taskId: string) => {
      if (!taskDetailModal.task) return;
      setPushModal({
        isOpen: true,
        item: {
          type: 'task',
          id: taskId,
          title: taskDetailModal.task.title,
          description: taskDetailModal.task.description,
          recordingId,
        },
      });
      setTaskDetailModal({ isOpen: false, task: null });
    },
    [taskDetailModal.task, recordingId]
  );

  const handleGenerateDocument = useCallback(
    async (agentId: string, additionalContext?: string) => {
      setIsGeneratingDoc(agentId);
      const res = await generateDocument(recordingId, agentId, additionalContext);
      if (res.success) {
        const docsRes = await getGeneratedDocuments(recordingId);
        if (docsRes.success && docsRes.data)
          setGeneratedDocuments(
            docsRes.data as (GeneratedDocument & { agent: Agent })[]
          );
      } else {
        showError({ code: 'E3601' as ErrorCode, message: res.error || 'Failed to generate document' });
      }
      setIsGeneratingDoc(null);
    },
    [recordingId]
  );

  const handleAsk = useCallback(
    (question: string) => {
      setChatPrefill(question);
      setShowChat(true);
    },
    []
  );

  // ── transcript editing (H4) ──
  const handleSegmentSave = useCallback(
    async (segmentId: string, text: string) => {
      const res = await spreixFetch(
        `/api/recordings/${recordingId}/transcript/${segmentId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error?.message || 'Could not save this correction');
      }
      const data = await res.json();
      setLocalEdits((prev) => ({ ...prev, [segmentId]: data?.data?.editedText ?? text }));
    },
    [recordingId]
  );

  // ── clips (H3) ──
  const DEFAULT_CLIP_SECONDS = 30;

  const openClipFromPlayer = useCallback(() => {
    const current = videoRef.current?.currentTime ?? 0;
    const total = videoDuration ?? recording?.durationSeconds ?? 0;
    const startMs = Math.floor(current * 1000);
    const endSeconds = total > 0
      ? Math.min(current + DEFAULT_CLIP_SECONDS, total)
      : current + DEFAULT_CLIP_SECONDS;
    setClipDialog({
      isOpen: true,
      startMs,
      endMs: Math.max(startMs + 1000, Math.floor(endSeconds * 1000)),
      title: recording?.title || 'Clip',
    });
  }, [videoDuration, recording?.durationSeconds, recording?.title]);

  const openClipFromSegment = useCallback((line: TranscriptLine) => {
    const startMs = Math.floor(line.startTime * 1000);
    const endMs = line.endTime
      ? Math.floor(line.endTime * 1000)
      : startMs + DEFAULT_CLIP_SECONDS * 1000;
    setClipDialog({
      isOpen: true,
      startMs,
      endMs: Math.max(startMs + 1000, endMs),
      // The line itself is the most useful title the user can start from.
      title: line.text.slice(0, 80),
    });
  }, []);

  const recId = recording?.id;
  const recTitle = recording?.title ?? null;
  const recPlatform = recording?.platform ?? null;
  const bulkAssignRecording = useMemo(
    () => (recId ? { id: recId, title: recTitle, platform: recPlatform } : null),
    [recId, recTitle, recPlatform]
  );

  // ── loading ──
  if (isLoading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'var(--accent)' }} />
      </div>
    );
  }

  if (error || !recording) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center gap-4">
        <AlertCircle className="h-12 w-12 text-red-500" />
        <p style={{ color: 'var(--ink-2)', fontFamily: 'var(--font-v2-sans)' }}>
          {error && !isNotFoundError(error) ? 'Failed to load recording' : 'Recording not found'}
        </p>
        {error && !isNotFoundError(error) ? (
          <Button onClick={() => window.location.reload()}>Retry</Button>
        ) : (
          <Button onClick={() => router.push('/v2/library')}>Back to library</Button>
        )}
      </div>
    );
  }

  // ── user object for PageShell ──
  const shellUser = {
    name: v2User.name || 'You',
    email: v2User.email,
    avatarUrl: v2User.imageUrl || undefined,
  };

  const recWithProject = recording as unknown as RecordingWithProject;

  return (
    <PageShell
      user={shellUser}
      breadcrumb={null}
    >
      {/*
       * Outer wrapper — mirrors the rec-main pattern from v2-recording.html.
       * On desktop: left main (video + insights) + right sticky column (tabs).
       * On mobile:  stacked, tabs fill full width.
       */}
      <div
        className="w-full space-y-5 pb-24"
        style={{ fontFamily: 'var(--font-v2-sans)' }}
      >
        {/* ── Recording Header ── */}
        <RecordingHeader
          recordingId={recording.id}
          title={recording.title}
          status={recording.status}
          analysisStatus={analysis?.status}
          startedAt={recording.startedAt}
          durationSeconds={recording.durationSeconds}
          participantCount={recording.participantCount}
          platform={recording.platform}
          projectName={recWithProject?.project?.name}
          isLive={isLive}
          hasAnalysis={!!analysis}
          isRetrying={isRetrying}
          onShare={() => setShowShareModal(true)}
          onDelete={() => setShowDeleteModal(true)}
          onAssignProject={() => setShowAssignProjectModal(true)}
          onBulkAssign={() => setShowBulkAssignModal(true)}
          onPush={() => setShowPushModal(true)}
          onRetryAnalysis={handleRetry}
        />
        {isLocal() && <LocalReadAloud analysis={analysis} />}

        {/* The bot never recorded (failed / not admitted): the reason and the
            retry, for users who open the meeting from the library. */}
        <BotFailureNotice
          status={recording.status}
          errorMessage={recording.errorMessage}
          meetingUrl={recording.meetingUrl}
        />

        {/* How the meeting ended (everyone left / removed / host ended it / time
            limit / stopped), for a recording the bot did make. */}
        <EndReasonNotice status={recording.status} endReason={recording.endReason} />

        {/*
         * Two-column body (desktop) — mirrors rec-body from the mockup.
         * Left: 1fr,  Right: 380px sticky.
         * On < 1280px the right column drops below (grid-cols-1).
         */}
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6 items-start">

          {/* ── LEFT COLUMN ── */}
          <div className="space-y-5 min-w-0">

            {/* Video / audio player */}
            <MediaPlayer
              videoRef={videoRef}
              videoUrl={videoUrl}
              isLive={isLive}
              status={recording.status}
              elapsedTime={elapsedTime}
              durationSeconds={recording.durationSeconds}
              videoDuration={videoDuration}
              videoError={videoError}
              isRefreshingUrl={isRefreshingUrl}
              onVideoTimeUpdate={handleVideoTimeUpdate}
              onVideoLoadedMetadata={handleVideoLoadedMetadata}
              onVideoError={handleVideoErrorEvent}
              onManualRetryVideo={handleManualRetryVideo}
            />

            {/* Real analysis progress while a run is in flight. The analysis
                row, its seven steps, their startedAt/completedAt/durationMs and
                resultCount are all persisted by the pipeline and exposed at
                /api/analyses/[id]/progress — StepProgress has been reading that
                endpoint since it was written but was imported by nothing, so a
                2-12 minute wait showed one indefinite "Processing recording…"
                spinner with no idea whether it was advancing. Mounted here, and
                only while the run is unfinished, so it disappears with the rest
                of the pending state. */}
            {analysisInFlight && analysis?.id && (
              <div
                className="rounded-[var(--r-lg)] p-4"
                style={{ background: 'var(--surface-1)', border: '1px solid var(--line)' }}
              >
                <StepProgress analysisId={analysis.id} />
              </div>
            )}

            {/* Clip the moment currently under the playhead */}
            {!isLive && videoUrl && (
              <div className="flex justify-end">
                <button
                  onClick={openClipFromPlayer}
                  className="inline-flex items-center gap-1.5 rounded-[var(--r-sm)] px-2.5 py-1.5 text-[12px] transition-colors hover:opacity-80"
                  style={{
                    border: '1px solid var(--line)',
                    background: 'var(--surface-1)',
                    color: 'var(--ink-2)',
                  }}
                >
                  <Scissors size={13} />
                  Clip from here
                </button>
              </div>
            )}

            {/* Speaker timeline */}
            {speakerTimelineEntries.length > 0 && (
              <SpeakerTimeline
                speakers={speakerTimelineEntries}
                durationSeconds={recording.durationSeconds}
              />
            )}

            {/* Talk time — ground truth from transcript segments (roadmap
                P4 · W1 item 3), not gated by any org flag */}
            {talkTimeData && talkTimeData.speakers.length > 0 && (
              <TalkTimeBar speakers={talkTimeData.speakers} totalSeconds={talkTimeData.totalSeconds} />
            )}

            {/* Consent evidence — was the meeting told it was being recorded */}
            <ConsentNoticeCard
              source={recording.source}
              status={recording.status}
              notices={recording.consentNotices}
            />

            {/* Recap email — who got it, and send it to more people */}
            {!isLive && recording.status === 'completed' && (
              <RecapDeliveryCard recordingId={recording.id} />
            )}

            {/* Screen moments — visual pipeline frames (spec §4.3) */}
            {visualsData?.visuals && visualsData.visuals.length > 0 && (
              <Filmstrip
                frames={visualsData.visuals}
                activeFrameId={activeFrameId}
                onFrameClick={(tMs) => handleTimestampClick(tMs / 1000)}
              />
            )}

            {/* Expanded transcript — full-width reading surface, same
                component/state as the rail (see the "Expand" button in the
                Transcript tab). Only one TranscriptPanel is ever mounted at
                a time, so click-to-seek and inline editing keep working
                without forking any state. */}
            {isTranscriptExpanded && !isLoading && (
              <div style={{ height: '70vh' }}>
                <TranscriptPanel
                  layout="expanded"
                  isExpanded
                  onToggleExpand={() => setIsTranscriptExpanded(false)}
                  transcript={transcript}
                  chapters={chapters}
                  activeSegmentId={activeSegmentId}
                  citedSegmentId={citedSegmentId}
                  citeNonce={citeNonce}
                  isAutoScrollEnabled={isAutoScrollEnabled}
                  isLive={isLive}
                  transcriptRef={transcriptRef}
                  activeSegmentRef={activeSegmentRef}
                  onToggleAutoScroll={() => setIsAutoScrollEnabled((p) => !p)}
                  onTimestampClick={handleTimestampClick}
                  visuals={visualsData?.visuals}
                  activeVisualId={activeFrameId}
                  onVisualClick={(tMs) => handleTimestampClick(tMs / 1000)}
                  onSegmentSave={isLive ? undefined : handleSegmentSave}
                  onClipSegment={isLive ? undefined : openClipFromSegment}
                />
              </div>
            )}

            {/* Insights — editorial recap, decisions, risks, questions */}
            {isLoading ? (
              <InsightsPanelSkeleton />
            ) : (
              <InsightsPanel
                summary={summary}
                insights={insights}
                highlights={highlights}
                chapters={chapters}
                keyTopics={keyTopics}
                speakerBySegment={speakerBySegment}
                currentSeconds={currentSeconds}
                onSeek={(seconds) => handleJumpToMoment(seconds, null)}
                onJump={handleJumpToMoment}
              />
            )}
          </div>

          {/* ── RIGHT COLUMN ── sticky on desktop, natural flow on mobile ──
               On desktop the whole column is pinned to a viewport-relative
               height so the tabs card below AskCard can flex-fill down to
               the bottom of the screen instead of hard-capping at 420px
               (roadmap · transcript rail fix). */}
          <div className="xl:sticky xl:top-5 xl:self-start xl:flex xl:flex-col xl:h-[calc(100vh-6rem)] space-y-4">

            {/* Ask anything card */}
            <div className="xl:shrink-0">
              <AskCard
                onAsk={handleAsk}
                onOpenHistory={() => {
                  setChatPrefill(undefined);
                  setShowChat(true);
                }}
                isLoading={showChat}
              />
            </div>

            {/* Tabs: Actions / Transcript / Threads. No Recap tab: the recap
                lives in the main column (InsightsPanel) at every width. */}
            <div
              className="rounded-[var(--r-lg)] overflow-hidden xl:flex-1 xl:min-h-0 flex flex-col"
              style={{
                border: '1px solid var(--line)',
                background: 'var(--surface-1)',
                minHeight: 420,
              }}
            >
              <div className="p-4 flex-1 min-h-0 flex flex-col">
                <RecordingTabs
                  activeTab={activeTab}
                  onTabChange={setActiveTab}
                  actionCount={tasks.length}
                >
                  {{
                    actions: isLoading ? (
                      <ActionItemsPanelSkeleton />
                    ) : (
                      <ActionItemsPanel
                        tasks={tasks.map((t: Task) => ({
                          id: t.id,
                          title: t.title,
                          description: t.description,
                          ownerName: t.ownerName,
                          priority: t.priority,
                          dueDate: t.dueDate,
                          timestamp: t.timestamp,
                          sourceQuote: t.sourceQuote ?? null,
                        }))}
                        onTaskClick={(item) => openTaskDetail(item as unknown as Task)}
                        onJump={handleJumpToMoment}
                      />
                    ),
                    transcript: isLoading ? (
                      <TranscriptPanelSkeleton />
                    ) : isTranscriptExpanded ? (
                      // The full transcript is already rendered full-width in
                      // the main column below — avoid re-rendering all 500+
                      // rows a second time in the rail.
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                        <p className="text-[12px]" style={{ color: 'var(--ink-3)' }}>
                          Transcript expanded below
                        </p>
                        <button
                          onClick={() => setIsTranscriptExpanded(false)}
                          className="text-[12px] font-medium hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Collapse
                        </button>
                      </div>
                    ) : (
                      <TranscriptPanel
                        layout="rail"
                        onToggleExpand={() => setIsTranscriptExpanded(true)}
                        transcript={transcript}
                        chapters={chapters}
                        activeSegmentId={activeSegmentId}
                        citedSegmentId={citedSegmentId}
                        citeNonce={citeNonce}
                        isAutoScrollEnabled={isAutoScrollEnabled}
                        isLive={isLive}
                        transcriptRef={transcriptRef}
                        activeSegmentRef={activeSegmentRef}
                        onToggleAutoScroll={() => setIsAutoScrollEnabled((p) => !p)}
                        onTimestampClick={handleTimestampClick}
                        visuals={visualsData?.visuals}
                        activeVisualId={activeFrameId}
                        onVisualClick={(tMs) => handleTimestampClick(tMs / 1000)}
                        onSegmentSave={isLive ? undefined : handleSegmentSave}
                        onClipSegment={isLive ? undefined : openClipFromSegment}
                      />
                    ),
                    threads: (
                      <RecordingThreadsPanel
                        recordingId={recordingId}
                        recordingTitle={recording.title}
                        status={recording.status}
                      />
                    ),
                  }}
                </RecordingTabs>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Chat slide-over (existing ChatPanel, v4 pattern) ── */}
      <AnimatePresence>
        {/* Both panels need a resolved session user. Before this, userId was
            DEMO_USER_ID, so they mounted instantly against the demo account. */}
        {showChat && userId && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/30 lg:hidden"
              onClick={() => { setShowChat(false); setChatPrefill(undefined); }}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 300 }}
              className="fixed right-0 top-0 z-50 h-full w-full max-w-md shadow-2xl"
              style={{ background: 'var(--surface-0)' }}
            >
              <div className="flex h-full flex-col">
                <div
                  className="flex items-center justify-between border-b px-4 py-3"
                  style={{ borderColor: 'var(--line)' }}
                >
                  <h2
                    className="font-semibold flex items-center gap-2 text-[15px]"
                    style={{ color: 'var(--ink-1)', fontFamily: 'var(--font-v2-sans)' }}
                  >
                    <MessageCircle className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                    Ask AI about this meeting
                  </h2>
                  <button
                    onClick={() => { setShowChat(false); setChatPrefill(undefined); }}
                    className="p-1.5 rounded-md hover:opacity-75 transition-opacity"
                    style={{ color: 'var(--ink-3)' }}
                    aria-label="Close chat"
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="flex-1 overflow-hidden">
                  <ChatPanelV2
                    recordingId={recordingId}
                    userId={userId}
                    initialMessage={chatPrefill}
                    onCitationClick={handleCitationClick}
                  />
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── Existing modal inventory (unchanged internals) ── */}

      {/* 1. Save to project */}
      {userId && (
      <SaveToProjectModal
        isOpen={saveModal.isOpen}
        onClose={() => setSaveModal((p) => ({ ...p, isOpen: false }))}
        onSave={handleSaveToProject}
        itemType={saveModal.itemType}
        itemTitle={saveModal.itemTitle}
        itemDescription={saveModal.itemDescription}
        initialPriority={saveModal.initialPriority}
        initialDueDate={saveModal.initialDueDate}
        meetingContext={saveModal.meetingContext}
        userId={userId}
      />
      )}

      {/* 2. Task detail */}
      <TaskDetailModal
        isOpen={taskDetailModal.isOpen}
        onClose={() => setTaskDetailModal({ isOpen: false, task: null })}
        task={taskDetailModal.task}
        onPushToExternal={handlePushToExternal}
      />

      {/* 3. Push to provider */}
      {pushModal.item && (
        <PushToProviderModal
          isOpen={pushModal.isOpen}
          onClose={() => setPushModal((p) => ({ ...p, isOpen: false }))}
          item={pushModal.item}
          onSuccess={(result: { provider: string }) => {
            showSuccess(`Successfully pushed to ${result.provider}!`);
            setPushModal((p) => ({ ...p, isOpen: false }));
            window.location.reload();
          }}
        />
      )}

      {/* 4. Bulk assign */}
      <BulkAssignModal
        isOpen={showBulkAssignModal}
        onClose={() => setShowBulkAssignModal(false)}
        recording={bulkAssignRecording}
      />

      {/* 5. Assign to project */}
      <AssignToProjectModal
        isOpen={showAssignProjectModal}
        onClose={() => setShowAssignProjectModal(false)}
        recordingId={recordingId}
        recordingTitle={recording?.title || null}
        currentProjectId={recWithProject?.projectId || null}
        currentProjectName={recWithProject?.project?.name || null}
      />

      {/* 6. Share */}
      <ShareDialog
        isOpen={showShareModal}
        recordingId={recordingId}
        recordingTitle={recording?.title}
        onClose={() => setShowShareModal(false)}
      />

      {/* 6b. Clip composer */}
      <ClipDialog
        isOpen={clipDialog.isOpen}
        recordingId={recordingId}
        startMs={clipDialog.startMs}
        endMs={clipDialog.endMs}
        defaultTitle={clipDialog.title}
        onClose={() => setClipDialog((p) => ({ ...p, isOpen: false }))}
      />

      {/* 6c. Push to Slack / Notion (roadmap 32 · I2/I3) */}
      <PushDialog
        recordingId={recordingId}
        open={showPushModal}
        onOpenChange={setShowPushModal}
      />

      {/* 7. Delete confirmation */}
      <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" />
              Delete Recording
            </DialogTitle>
            <DialogDescription className="pt-2">
              Are you sure you want to delete{' '}
              <span className="font-medium">{recording?.title || 'this recording'}</span>? This
              action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowDeleteModal(false)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteRecording} disabled={isDeleting}>
              {isDeleting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting…
                </>
              ) : (
                <>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
