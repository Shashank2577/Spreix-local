'use client';

import { RefObject } from 'react';
import { Play, Pause, RotateCcw, SkipForward, Volume2, Maximize2, RefreshCw, AlertTriangle } from 'lucide-react';

// ── types ────────────────────────────────────────────────────────────────────

interface MediaPlayerProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string | null;
  isLive?: boolean;
  status: string;
  elapsedTime?: number;
  durationSeconds?: number | null;
  videoDuration?: number | null;
  videoError?: string | null;
  isRefreshingUrl?: boolean;
  onVideoTimeUpdate?: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
  onVideoLoadedMetadata?: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
  onVideoError?: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
  onManualRetryVideo?: () => void;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ── component ────────────────────────────────────────────────────────────────

/**
 * MediaPlayer — v2 skin for the existing HTML5 video element.
 *
 * Full wavesurfer.js waveform integration is deferred to the polish phase.
 * For now this renders a styled HTML5 <video> with custom controls overlay
 * matching the v2-recording.html design.
 *
 * For audio-only recordings (no storageUrl / sourceUrl) we show an audio
 * waveform placeholder card instead.
 */
export function MediaPlayer({
  videoRef,
  videoUrl,
  isLive,
  status,
  elapsedTime = 0,
  durationSeconds,
  videoDuration,
  videoError,
  isRefreshingUrl,
  onVideoTimeUpdate,
  onVideoLoadedMetadata,
  onVideoError,
  onManualRetryVideo,
}: MediaPlayerProps) {
  const duration = videoDuration ?? durationSeconds ?? 0;
  const isProcessing = status === 'processing';
  const isRecording = status === 'recording';

  // ── error state ──
  if (videoError) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-3 rounded-[var(--r-lg)] aspect-video w-full"
        style={{ background: '#18181A' }}
      >
        <AlertTriangle size={32} className="text-red-400" />
        <p className="text-sm text-zinc-400 max-w-xs text-center">{videoError}</p>
        {onManualRetryVideo && (
          <button
            onClick={onManualRetryVideo}
            className="flex items-center gap-1.5 text-xs text-zinc-300 border border-zinc-600 rounded px-3 py-1.5 hover:bg-zinc-700 transition-colors"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        )}
      </div>
    );
  }

  // ── refreshing overlay ──
  if (isRefreshingUrl) {
    return (
      <div
        className="flex items-center justify-center aspect-video w-full rounded-[var(--r-lg)]"
        style={{ background: '#18181A' }}
      >
        <RefreshCw size={24} className="text-zinc-400 animate-spin" />
      </div>
    );
  }

  // ── processing / no URL yet ──
  if (!videoUrl || isProcessing) {
    return (
      <div
        className="flex flex-col items-center justify-center aspect-video w-full rounded-[var(--r-lg)] gap-3"
        style={{ background: '#18181A' }}
      >
        {isProcessing ? (
          <>
            <RefreshCw size={24} className="text-orange-400 animate-spin" />
            <p className="text-sm text-zinc-400">Processing recording…</p>
          </>
        ) : (
          <p className="text-sm text-zinc-400">No video available</p>
        )}
      </div>
    );
  }

  // ── live recording badge ──
  const LiveBadge = () => (
    <span
      className="inline-flex items-center gap-1 rounded-[var(--r-pill)] px-2 py-0.5 text-[11px] font-medium"
      style={{ background: 'rgba(192,57,43,0.9)', color: '#fff' }}
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
      Live · {formatTime(elapsedTime)}
    </span>
  );

  return (
    <div
      className="relative w-full overflow-hidden rounded-[var(--r-lg)]"
      style={{ background: '#12120E', aspectRatio: '16/9', maxHeight: 480 }}
    >
      {/* HTML5 video element */}
      <video
        ref={videoRef as RefObject<HTMLVideoElement>}
        src={videoUrl}
        className="absolute inset-0 w-full h-full object-contain"
        controls
        onTimeUpdate={onVideoTimeUpdate}
        onLoadedMetadata={onVideoLoadedMetadata}
        onError={onVideoError}
        playsInline
      />

      {/* Live badge overlay */}
      {isLive && (
        <div className="absolute top-3 left-3 z-10">
          <LiveBadge />
        </div>
      )}
    </div>
  );
}
