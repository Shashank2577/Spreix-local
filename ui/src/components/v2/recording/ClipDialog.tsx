'use client';

/**
 * V2 Clip composer — cuts a shareable moment out of a recording.
 *
 * Endpoints:
 *   POST   /api/recordings/[id]/clips { startMs, endMs, title, expiryDays }
 *   GET    /api/recordings/[id]/clips — list existing clips (no URLs)
 *   DELETE /api/recordings/[id]/clips?id=… — revoke a clip link
 * Public page: /share/clip/[token] (the token is the credential, as with
 * regular share links). The server stores only its hash, so a clip's URL
 * exists only in the create response; URLs created while the dialog is open
 * are kept in memory so they can be copied again.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixWebOrigin } from '@/native/web-links';
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Copy, ExternalLink, Loader2, Scissors, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/v2/dialog';
import { Button } from '@/components/ui/v2/button';
import { Input } from '@/components/ui/v2/input';
import { CLIP_EXPIRY_OPTIONS, formatLinkExpiry } from '@/lib/share-expiry';

/** Shape returned by GET /api/recordings/[id]/clips (and POST's `data.clip`). */
interface ClipRow {
  id: string;
  title: string;
  startMs: number;
  endMs: number;
  /** null = never expires */
  expiresAt: string | null;
  createdAt: string;
}

interface ClipDialogProps {
  isOpen: boolean;
  onClose: () => void;
  recordingId: string;
  /** Prefill — the player position, or the transcript line that was clipped. */
  startMs: number;
  endMs: number;
  defaultTitle: string;
}

/** `h:mm:ss` past the hour, `m:ss` below it — the way the player labels time. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes);
  return `${hours > 0 ? `${hours}:` : ''}${mm}:${String(seconds).padStart(2, '0')}`;
}

/** Accepts `ss`, `m:ss` or `h:mm:ss`; null when the input isn't a clock. */
export function parseClock(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+(:\d{1,2}){0,2}$/.test(trimmed)) return null;
  const parts = trimmed.split(':').map(Number);
  const seconds = parts.reduce((total, part) => total * 60 + part, 0);
  return seconds * 1000;
}

function formatClipDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers that block clipboard in non-HTTPS contexts
    try {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      return true;
    } catch {
      return false;
    }
  }
}

export function ClipDialog({
  isOpen,
  onClose,
  recordingId,
  startMs,
  endMs,
  defaultTitle,
}: ClipDialogProps) {
  const [start, setStart] = useState(formatClock(startMs));
  const [end, setEnd] = useState(formatClock(endMs));
  const [title, setTitle] = useState(defaultTitle);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expiryDays, setExpiryDays] = useState(30);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // ── existing clips (list / revoke) ──────────────────────────────────────
  const [clips, setClips] = useState<ClipRow[] | null>(null);
  const [clipsError, setClipsError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // id → URL for clips created in this session (the server cannot return them again).
  const [createdUrls, setCreatedUrls] = useState<Record<string, string>>({});

  const fetchClips = useCallback(async () => {
    setClipsError(null);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/clips`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setClipsError(data?.error?.message ?? 'Failed to load clips');
        return;
      }
      setClips(data?.data ?? []);
    } catch {
      setClipsError('Failed to load clips');
    }
  }, [recordingId]);

  // Reopening with a new player position must reset the form, otherwise the
  // dialog silently keeps the previous clip's range.
  useEffect(() => {
    if (!isOpen) return;
    setStart(formatClock(startMs));
    setEnd(formatClock(endMs));
    setTitle(defaultTitle);
    setError(null);
    setClipUrl(null);
    setCopied(false);
    setConfirmId(null);
    void fetchClips();
  }, [isOpen, startMs, endMs, defaultTitle, fetchClips]);

  const handleRevoke = useCallback(
    async (clipId: string) => {
      setRevokingId(clipId);
      setClipsError(null);
      try {
        const res = await spreixFetch(
          `/api/recordings/${recordingId}/clips?id=${encodeURIComponent(clipId)}`,
          { method: 'DELETE' },
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setClipsError(data?.error?.message ?? 'Failed to revoke clip');
          return;
        }
        setClips((prev) => (prev ?? []).filter((c) => c.id !== clipId));
        setConfirmId(null);
      } catch {
        setClipsError('Failed to revoke clip');
      } finally {
        setRevokingId(null);
      }
    },
    [recordingId],
  );

  const handleCopyClipLink = useCallback(
    async (clip: ClipRow) => {
      const url = createdUrls[clip.id];
      if (url && (await copyToClipboard(url))) {
        setCopiedId(clip.id);
        setTimeout(() => setCopiedId(null), 2000);
      }
    },
    [createdUrls],
  );

  const handleCreate = useCallback(async () => {
    const parsedStart = parseClock(start);
    const parsedEnd = parseClock(end);
    if (parsedStart === null || parsedEnd === null) {
      setError('Use m:ss or h:mm:ss for the start and end times.');
      return;
    }
    if (parsedEnd <= parsedStart) {
      setError('The end time must come after the start time.');
      return;
    }
    if (!title.trim()) {
      setError('Give the clip a title.');
      return;
    }

    setIsCreating(true);
    setError(null);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/clips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startMs: parsedStart,
          endMs: parsedEnd,
          title: title.trim(),
          expiryDays,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? 'Failed to create clip');
        return;
      }
      // Rebuild the URL from the browser origin — NEXT_PUBLIC_APP_URL can
      // differ per environment (same reason ShareDialog does this). This
      // response is the only time the token is available.
      const created: { id?: string; shareToken?: string } | undefined = data?.data?.clip;
      const url =
        created?.id && created.shareToken
          ? `${spreixWebOrigin()}/share/clip/${created.shareToken}`
          : null;
      if (url && created?.id) setCreatedUrls((prev) => ({ ...prev, [created.id as string]: url }));
      setClipUrl(url);
      if (url && (await copyToClipboard(url))) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
      void fetchClips();
    } catch {
      setError('Failed to create clip');
    } finally {
      setIsCreating(false);
    }
  }, [start, end, title, expiryDays, recordingId, fetchClips]);

  const parsedStart = parseClock(start);
  const parsedEnd = parseClock(end);
  const lengthMs =
    parsedStart !== null && parsedEnd !== null && parsedEnd > parsedStart
      ? parsedEnd - parsedStart
      : null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[var(--ink-1)]">
            <Scissors className="h-4 w-4" />
            Create a clip
          </DialogTitle>
          <DialogDescription className="text-[13px] text-[var(--ink-3)]">
            Share one moment instead of the whole meeting. Anyone with the link
            can watch the clip and read its transcript.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-2.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
            <span className="text-xs text-[var(--ink-2)]">{error}</span>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-end gap-2">
            <label className="flex-1 space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-3)]">
                Start
              </span>
              <Input
                value={start}
                onChange={(e) => setStart(e.target.value)}
                placeholder="0:00"
                className="text-[13px]"
                aria-label="Clip start time"
              />
            </label>
            <label className="flex-1 space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-3)]">
                End
              </span>
              <Input
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                placeholder="0:30"
                className="text-[13px]"
                aria-label="Clip end time"
              />
            </label>
          </div>

          <p className="text-[11px] text-[var(--ink-3)]">
            {lengthMs !== null
              ? `Clip length · ${formatClock(lengthMs)}`
              : 'Times use m:ss or h:mm:ss.'}
          </p>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-3)]">
              Title
            </span>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={500}
              placeholder="What happens in this clip?"
              className="text-[13px]"
              aria-label="Clip title"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-3)]">
              Link expiry
            </span>
            <select
              value={expiryDays}
              onChange={(e) => setExpiryDays(Number(e.target.value))}
              disabled={!!clipUrl}
              aria-label="Clip link expiry"
              className="h-8 w-full rounded-md border border-[var(--line)] bg-[var(--surface-0)] px-2 text-[13px] text-[var(--ink-1)]"
            >
              {CLIP_EXPIRY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {clipUrl ? (
          <div className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--surface-0)] p-2.5">
            <p className="truncate font-mono text-[11px] text-[var(--ink-2)]">{clipUrl}</p>
            <div className="flex items-center gap-2">
              <Button
                variant="accent"
                size="sm"
                className="gap-1.5"
                onClick={async () => {
                  if (await copyToClipboard(clipUrl)) {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }
                }}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy link'}
              </Button>
              <a
                href={clipUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[12px] text-[var(--accent)] hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open
              </a>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={isCreating}>
              Cancel
            </Button>
            <Button
              variant="accent"
              size="sm"
              className="gap-1.5"
              onClick={handleCreate}
              disabled={isCreating}
            >
              <Scissors className="h-3.5 w-3.5" />
              {isCreating ? 'Creating…' : 'Create clip'}
            </Button>
          </div>
        )}

        {/* Existing clips — list / copy / revoke */}
        <div className="space-y-2 border-t border-[var(--line)] pt-3">
          <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--ink-3)]">
            Your clips
          </span>

          {clipsError && (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-2.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
              <span className="text-xs text-[var(--ink-2)]">{clipsError}</span>
            </div>
          )}

          {clips === null ? (
            <p className="text-[12px] text-[var(--ink-3)]">Loading…</p>
          ) : clips.length === 0 ? (
            <p className="text-[12px] text-[var(--ink-3)]">No clips yet</p>
          ) : (
            <ul className="max-h-48 space-y-1.5 overflow-y-auto">
              {clips.map((clip) => (
                <li
                  key={clip.id}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface-0)] p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-[var(--ink-1)]">
                        {clip.title}
                      </p>
                      <p className="text-[11px] text-[var(--ink-3)]">
                        {formatClock(clip.startMs)}–{formatClock(clip.endMs)} · {formatClipDate(clip.createdAt)} ·{' '}
                        {formatLinkExpiry(clip.expiresAt)}
                      </p>
                    </div>

                    {confirmId === clip.id ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-[11px] text-[var(--ink-2)]">Revoke?</span>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-6 px-2 text-[11px] text-[var(--danger)] hover:border-[var(--danger)]"
                          onClick={() => handleRevoke(clip.id)}
                          disabled={revokingId === clip.id}
                        >
                          {revokingId === clip.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            'Yes'
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => setConfirmId(null)}
                          disabled={revokingId === clip.id}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1">
                        {createdUrls[clip.id] && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Copy clip link"
                            onClick={() => handleCopyClipLink(clip)}
                          >
                            {copiedId === clip.id ? (
                              <Check className="h-3.5 w-3.5 text-[var(--positive)]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Revoke clip"
                          className="text-[var(--danger)]"
                          onClick={() => setConfirmId(clip.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
