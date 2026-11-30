'use client';

/**
 * ExportFormatCard
 *
 * Card for a single export format. File formats download from
 * GET /api/export/[recordingId]?format=<id> (roadmap 31 · H1/H2). The email
 * format sends the existing post-meeting digest on demand via
 * POST /api/recordings/[id]/send-digest — the recipients (owner + any
 * opted-in participants) are decided server-side, so there's no compose-to
 * input here.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useCallback } from 'react';
import Link from 'next/link';
import { Download, Send, Loader2, AlertCircle, Check } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { cn } from '@/lib/utils';
import type { ExportFormat } from './types';

// ── icon map ───────────────────────────────────────────────────────────────────

const FORMAT_ICONS: Record<string, string> = {
  markdown: '📝',
  pdf: '📄',
  docx: '📃',
  srt: '💬',
  vtt: '💬',
  json: '{ }',
  csv: '📊',
  email: '📧',
};

// ── types ──────────────────────────────────────────────────────────────────────

interface ExportFormatCardProps {
  recordingId: string;
  format: ExportFormat;
}

// ── component ──────────────────────────────────────────────────────────────────

export function ExportFormatCard({ recordingId, format }: ExportFormatCardProps) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [upgradeUrl, setUpgradeUrl] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  /* ── download ─────────────────────────────────────────────────────────── */

  const handleDownload = useCallback(async () => {
    if (format.comingSoon || downloading) return;
    setDownloading(true);
    setDownloadError(null);

    try {
      const res = await spreixFetch(`/api/export/${recordingId}?format=${format.id}`);
      if (!res.ok) throw new Error(`Export failed (${res.status})`);

      const blob = await res.blob();
      // The route sets Content-Disposition; mirror its filename locally so the
      // saved file is named after the meeting rather than the recording id.
      const disposition = res.headers.get('Content-Disposition') || '';
      const named = /filename="([^"]+)"/.exec(disposition)?.[1];
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = named || `export.${format.fileExtension ?? format.id}`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(url), 100);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setDownloading(false);
    }
  }, [format, downloading, recordingId]);

  /* ── email ────────────────────────────────────────────────────────────── */

  const handleSendEmail = useCallback(async () => {
    if (sending) return;
    setSending(true);
    setSendError(null);
    setUpgradeUrl(null);

    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/send-digest`, {
        method: 'POST',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body?.code === 'QUOTA_EXCEEDED') {
          setUpgradeUrl(body?.quota?.upgradeUrl ?? null);
          setSendError(body?.error ?? 'Monthly AI action limit reached');
        } else {
          setSendError(body?.error?.message ?? 'Failed to send digest email');
        }
        return;
      }
      const to: string | undefined = body?.data?.to;
      const others: string[] = body?.data?.recipients ?? [];
      setSentTo(
        to ? `${to}${others.length > 0 ? ` + ${others.length} more` : ''}` : 'recipients',
      );
      setTimeout(() => setSentTo(null), 5000);
    } catch {
      setSendError('Failed to send digest email');
    } finally {
      setSending(false);
    }
  }, [sending, recordingId]);

  /* ── render ───────────────────────────────────────────────────────────── */

  const isEmail = format.id === 'email';

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-[var(--r-lg)] border bg-[var(--surface-1)] p-5 transition-all duration-150',
        format.comingSoon
          ? 'border-[var(--line)] opacity-60'
          : 'border-[var(--line)] hover:-translate-y-0.5 hover:shadow-[0_4px_16px_rgba(0,0,0,0.08)] hover:border-[var(--ink-4)]',
      )}
    >
      {/* Icon + label */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="text-2xl leading-none" aria-hidden="true">
            {FORMAT_ICONS[format.id] ?? '📁'}
          </span>
          <div>
            <p className="text-[13px] font-semibold text-[var(--ink-1)]">
              {format.label}
            </p>
            {format.fileExtension && (
              <p className="text-[11px] text-[var(--ink-3)]">
                .{format.fileExtension}
              </p>
            )}
          </div>
        </div>
        {format.comingSoon && (
          <span className="shrink-0 rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-3)] uppercase tracking-wide">
            Soon
          </span>
        )}
      </div>

      {/* Description */}
      <p className="flex-1 text-[12px] leading-[1.6] text-[var(--ink-2)]">
        {format.description}
      </p>

      {/* Action */}
      {isEmail ? (
        <div className="flex flex-col gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleSendEmail}
            disabled={format.comingSoon || sending}
            className="gap-1.5 self-start"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {sending ? 'Sending…' : 'Send email'}
          </Button>
          {sentTo && (
            <p className="flex items-center gap-1 text-[11px] text-[var(--positive)]">
              <Check className="h-3 w-3 shrink-0" />
              Sent to {sentTo}
            </p>
          )}
          {sendError && (
            <p className="flex items-center gap-1 text-[11px] text-[var(--danger)]">
              <AlertCircle className="h-3 w-3 shrink-0" />
              {sendError}
              {upgradeUrl && (
                <Link href={upgradeUrl} className="ml-1 underline">
                  Upgrade
                </Link>
              )}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleDownload}
            disabled={format.comingSoon || downloading}
            className="gap-1.5 self-start"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {downloading
              ? 'Preparing…'
              : format.comingSoon
                ? 'Coming soon'
                : `Export .${format.fileExtension ?? format.id}`}
          </Button>
          {downloadError && (
            <p className="flex items-center gap-1 text-[11px] text-[var(--danger)]">
              <AlertCircle className="h-3 w-3 shrink-0" />
              {downloadError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
