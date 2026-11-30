'use client';

/**
 * V2 Share dialog — create/manage public links for a recording.
 *
 * Endpoints:
 *   GET    /api/recordings/[id]/share          → list active links (metadata only)
 *   POST   /api/recordings/[id]/share          → create link { expiryDays }
 *                                               (0 = never, else 1–365 days)
 *   DELETE /api/recordings/[id]/share?id=…     → revoke
 *
 * Public page: /share/[token]
 *
 * The server stores only a hash of each link's token, so a link's URL exists
 * only in the create response. URLs of links created while this dialog is
 * open are kept in memory so they can be copied again; older links show their
 * expiry and can be revoked, but their URL cannot be shown.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixWebOrigin } from '@/native/web-links';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/v2/dialog';
import { Button } from '@/components/ui/v2/button';
import { ExpiryPicker } from '@/components/share/ExpiryPicker';
import {
  DEFAULT_SHARE_EXPIRY_DRAFT,
  formatExpiryDate,
  parseShareExpiryDraft,
  type ShareExpiryDraft,
} from '@/lib/share-expiry';

interface ShareLink {
  id: string;
  expiryDays: number;
  /** null = never expires */
  expiresAt: string | null;
  createdAt: string;
}

interface ShareDialogProps {
  isOpen: boolean;
  onClose: () => void;
  recordingId: string;
  recordingTitle?: string | null;
}

function formatCreated(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'at an unknown time';
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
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

export function ShareDialog({
  isOpen,
  onClose,
  recordingId,
  recordingTitle,
}: ShareDialogProps) {
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expiry, setExpiry] = useState<ShareExpiryDraft>(DEFAULT_SHARE_EXPIRY_DRAFT);
  const parsedExpiry = parseShareExpiryDraft(expiry);
  // id → URL for links created in this session (the server cannot return them again).
  const [createdUrls, setCreatedUrls] = useState<Record<string, string>>({});

  const fetchLinks = useCallback(async () => {
    if (!recordingId) return;
    setIsLoading(true);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/share`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.data)) {
        setLinks(data.data as ShareLink[]);
      }
    } catch {
      // List fetch is best-effort; creation errors surface below.
    } finally {
      setIsLoading(false);
    }
  }, [recordingId]);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setCopiedId(null);
      fetchLinks();
    }
  }, [isOpen, fetchLinks]);

  async function handleCreate() {
    if (!parsedExpiry.ok) return;
    setIsCreating(true);
    setError(null);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiryDays: parsedExpiry.days }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? 'Failed to create share link');
        return;
      }
      // Build the URL from the browser origin so it is right in every
      // environment (the API uses NEXT_PUBLIC_APP_URL, which can differ).
      const created: { id?: string; token?: string } | undefined = data?.data?.shareLink;
      if (created?.id && created.token) {
        const url = `${spreixWebOrigin()}/share/${created.token}`;
        setCreatedUrls((prev) => ({ ...prev, [created.id as string]: url }));
        if (await copyToClipboard(url)) {
          setCopiedId(created.id);
          setTimeout(() => setCopiedId(null), 2000);
        }
      }
      await fetchLinks();
    } catch {
      setError('Failed to create share link');
    } finally {
      setIsCreating(false);
    }
  }

  async function handleCopy(link: ShareLink) {
    const url = createdUrls[link.id];
    if (!url) return;
    if (await copyToClipboard(url)) {
      setCopiedId(link.id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  }

  async function handleRevoke(link: ShareLink) {
    setRevokingId(link.id);
    setError(null);
    try {
      const res = await spreixFetch(
        `/api/recordings/${recordingId}/share?id=${encodeURIComponent(link.id)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error?.message ?? 'Failed to revoke link');
        return;
      }
      setLinks((prev) => prev.filter((l) => l.id !== link.id));
    } catch {
      setError('Failed to revoke link');
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        data-testid="share-dialog"
        // grid-cols-[minmax(0,1fr)]: a grid track is min-content wide by default, so a long
        // path or a row of buttons would stretch the track past the panel. On phones the
        // dialog becomes a bottom sheet.
        className="max-h-[90dvh] w-[calc(100vw-32px)] max-w-lg grid-cols-[minmax(0,1fr)] overflow-y-auto overflow-x-hidden p-5 sm:p-6 max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"
      >
        <DialogHeader className="min-w-0 pr-8">
          <DialogTitle className="flex min-w-0 items-center gap-2 text-[var(--ink-1)]">
            <Link2 className="h-4 w-4" />
            Share recording
          </DialogTitle>
          <DialogDescription className="break-words text-[13px] text-[var(--ink-2)]">
            Create a public link to{' '}
            <span className="break-words font-medium text-[var(--ink-1)]">
              {recordingTitle || 'this recording'}
            </span>
            . Anyone with the link can view the shared page.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div role="alert" className="flex min-w-0 items-start gap-2 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-2.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
            <span className="min-w-0 break-words text-xs text-[var(--ink-1)]">{error}</span>
          </div>
        )}

        {/* Create new link */}
        <div className="min-w-0 space-y-2.5">
          <ExpiryPicker value={expiry} onChange={setExpiry} disabled={isCreating} idPrefix="share-dialog" />
          <div className="flex justify-end">
            <Button
              variant="accent"
              size="sm"
              onClick={handleCreate}
              disabled={isCreating || !parsedExpiry.ok}
              className="shrink-0 gap-1.5"
            >
              <Plus className="h-3 w-3" />
              {isCreating ? 'Creating…' : 'Create link'}
            </Button>
          </div>
          <p className="break-words text-[11px] text-[var(--ink-3)]">
            New links are copied to your clipboard automatically. For security,
            a link&apos;s URL is shown only when it is created.
          </p>
        </div>

        {/* Existing links */}
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
            Active links
          </p>
          {isLoading ? (
            <p className="text-sm text-[var(--ink-2)]">Loading…</p>
          ) : links.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface-1)] px-3 py-5 text-center text-[13px] text-[var(--ink-2)]">
              No active links yet. Create one above to share this recording.
            </p>
          ) : (
            <ul className="min-w-0 space-y-2">
              {links.map((link) => {
                const url = createdUrls[link.id];
                const path = url ? url.replace(spreixWebOrigin(), '') : null;
                return (
                <li
                  key={link.id}
                  data-testid="share-link-row"
                  className="min-w-0 overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface-1)] p-2.5"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <code
                      title={path ?? undefined}
                      className="min-w-0 flex-1 basis-40 truncate font-v2-mono text-[11.5px] text-[var(--ink-1)]"
                    >
                      {path ?? `Link created ${formatCreated(link.createdAt)}`}
                    </code>
                    {url && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopy(link)}
                          className="shrink-0 gap-1 px-2"
                        >
                          {copiedId === link.id ? (
                            <>
                              <Check className="h-3 w-3" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          asChild
                          className="shrink-0 gap-1 px-2"
                        >
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-3 w-3" />
                            View
                          </a>
                        </Button>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={revokingId === link.id}
                      onClick={() => handleRevoke(link)}
                      aria-label="Revoke link"
                      className="shrink-0 px-2 text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                  <p className="mt-1 break-words text-[11px] text-[var(--ink-3)]">
                    Created {formatCreated(link.createdAt)} · {formatExpiryDate(link.expiresAt)}
                  </p>
                </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
