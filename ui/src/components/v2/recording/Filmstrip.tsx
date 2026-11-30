'use client';

import { useState } from 'react';
import { Maximize2, X } from 'lucide-react';

// ── types ────────────────────────────────────────────────────────────────────

export interface VisualFrame {
  id: string;
  tMs: number;
  url: string | null;
  source: string;
  caption: string | null;
  entities?: unknown;
}

interface FilmstripProps {
  frames: VisualFrame[];
  activeFrameId?: string | null;
  onFrameClick?: (tMs: number) => void;
}

function formatTs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ── component ────────────────────────────────────────────────────────────────

/**
 * Filmstrip — horizontally scrollable strip of representative frames from the
 * visual pipeline. Click a frame to seek the video to that moment; hover shows
 * the Gemini caption as a quick tooltip. The expand button opens a larger
 * panel with the full image and caption — the tooltip alone doesn't work on
 * touch devices and truncates long captions. Frames whose signed URL failed
 * to mint render as a placeholder tile so timeline position is still visible.
 */
export function Filmstrip({ frames, activeFrameId, onFrameClick }: FilmstripProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  if (!frames || frames.length === 0) return null;

  const expandedFrame = frames.find((f) => f.id === expandedId) ?? null;

  return (
    <div
      className="rounded-[var(--r-lg)] overflow-hidden"
      style={{ border: '1px solid var(--line)', background: 'var(--surface-1)' }}
    >
      <div
        className="flex items-center justify-between px-3 py-2 border-b"
        style={{ borderColor: 'var(--line)' }}
      >
        <span
          className="text-[11px] font-medium uppercase tracking-wide"
          style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-sans)' }}
        >
          Screen moments · {frames.length}
        </span>
      </div>
      <div
        className="flex gap-2 overflow-x-auto p-3"
        style={{
          scrollbarWidth: 'thin',
          scrollbarColor: 'var(--line) transparent',
        }}
      >
        {frames.map((frame) => {
          const isActive = frame.id === activeFrameId;
          return (
            <div
              key={frame.id}
              role="button"
              tabIndex={0}
              onClick={() => onFrameClick?.(frame.tMs)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onFrameClick?.(frame.tMs);
                }
              }}
              onMouseEnter={() => setHoveredId(frame.id)}
              onMouseLeave={() => setHoveredId(null)}
              className="shrink-0 relative rounded-[var(--r-md)] overflow-hidden transition-transform"
              style={{
                width: 128,
                height: 72,
                border: isActive ? '2px solid var(--accent)' : '1px solid var(--line)',
                cursor: 'pointer',
                background: 'var(--surface-2)',
              }}
              aria-label={`Screen at ${formatTs(frame.tMs)}${frame.caption ? `: ${frame.caption}` : ''}`}
            >
              {frame.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={frame.url}
                  alt={frame.caption ?? `Screen at ${formatTs(frame.tMs)}`}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center text-[10px]"
                  style={{ color: 'var(--ink-3)' }}
                >
                  {formatTs(frame.tMs)}
                </div>
              )}
              {/* Timestamp chip */}
              <span
                className="absolute bottom-1 left-1 px-1 rounded text-[10px]"
                style={{
                  background: 'rgba(0,0,0,0.65)',
                  color: '#fff',
                  fontFamily: 'var(--font-v2-mono)',
                }}
              >
                {formatTs(frame.tMs)}
              </span>
              {/* Expand — full-size image + full caption, no truncation and
                  usable on touch devices where hover never fires */}
              {frame.caption && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedId((prev) => (prev === frame.id ? null : frame.id));
                  }}
                  className="absolute top-1 right-1 rounded p-0.5 transition-opacity"
                  style={{ background: 'rgba(0,0,0,0.65)', color: '#fff' }}
                  aria-label={`Expand caption for screen at ${formatTs(frame.tMs)}`}
                >
                  <Maximize2 size={11} />
                </button>
              )}
              {/* Caption tooltip on hover */}
              {hoveredId === frame.id && frame.caption && (
                <span
                  className="absolute left-0 right-0 bottom-0 px-1.5 py-1 text-[10px] leading-tight truncate"
                  style={{ background: 'rgba(0,0,0,0.75)', color: '#fff' }}
                >
                  {frame.caption}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {/* Expanded frame — full image + untruncated caption */}
      {expandedFrame && expandedFrame.caption && (
        <div
          className="flex gap-3 p-3 border-t"
          style={{ borderColor: 'var(--line)', background: 'var(--surface-2)' }}
        >
          <div
            className="shrink-0 rounded-[var(--r-md)] overflow-hidden"
            style={{ width: 240, height: 135, background: 'var(--surface-1)' }}
          >
            {expandedFrame.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={expandedFrame.url}
                alt={expandedFrame.caption}
                className="w-full h-full object-cover"
              />
            ) : null}
          </div>
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <span
                className="text-[11px]"
                style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-v2-mono)' }}
              >
                {formatTs(expandedFrame.tMs)}
              </span>
              <button
                type="button"
                onClick={() => setExpandedId(null)}
                aria-label="Close expanded caption"
                style={{ color: 'var(--ink-3)' }}
              >
                <X size={14} />
              </button>
            </div>
            <p className="text-[13px]" style={{ color: 'var(--ink-1)' }}>
              {expandedFrame.caption}
            </p>
            <button
              type="button"
              onClick={() => onFrameClick?.(expandedFrame.tMs)}
              className="self-start text-[12px] font-medium rounded-[var(--r-sm)] px-2.5 py-1"
              style={{ background: 'var(--accent)', color: 'var(--surface-0)' }}
            >
              Jump to this moment
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
