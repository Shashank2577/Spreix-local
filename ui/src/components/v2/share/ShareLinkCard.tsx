'use client';

/**
 * ShareLinkCard
 *
 * The share links of a recording, backed by the real API:
 *   GET    /api/recordings/[id]/share          active links (metadata only)
 *   POST   /api/recordings/[id]/share          { expiryDays } -> link + token once
 *   DELETE /api/recordings/[id]/share?id=...   revoke
 *
 * The server stores only a hash of each link's token, so a link's URL exists
 * only in the create response. URLs created while this card is mounted can be
 * copied again; links from an earlier visit show their true expiry and can be
 * revoked, but their URL cannot be shown. The expiry picker is the same one the
 * recording's Share dialog and the legacy modal use.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixWebOrigin } from '@/native/web-links';
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Copy, Link2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import { ExpiryPicker } from '@/components/share/ExpiryPicker';
import {
  DEFAULT_SHARE_EXPIRY_DRAFT,
  formatExpiryDate,
  parseShareExpiryDraft,
  type ShareExpiryDraft,
} from '@/lib/share-expiry';
import type { ShareLink } from './types';

interface ShareLinkCardProps {
  recordingId: string;
}

export function ShareLinkCard({ recordingId }: ShareLinkCardProps) {
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expiry, setExpiry] = useState<ShareExpiryDraft>(DEFAULT_SHARE_EXPIRY_DRAFT);
  // id -> URL for links created in this session (the server cannot return them again).
  const [createdUrls, setCreatedUrls] = useState<Record<string, string>>({});
  const parsedExpiry = parseShareExpiryDraft(expiry);

  const fetchLinks = useCallback(async () => {
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/share`);
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error?.message ?? 'Could not load share links');
        return;
      }
      if (Array.isArray(body.data)) setLinks(body.data as ShareLink[]);
    } catch {
      setError('Could not load share links');
    } finally {
      setIsLoading(false);
    }
  }, [recordingId]);

  useEffect(() => {
    void fetchLinks();
  }, [fetchLinks]);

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
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error?.message ?? 'Failed to create share link');
        return;
      }
      const created: { id?: string; token?: string } | undefined = body?.data?.shareLink;
      if (created?.id && created.token) {
        const url = `${spreixWebOrigin()}/share/${created.token}`;
        setCreatedUrls((prev) => ({ ...prev, [created.id as string]: url }));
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
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Could not copy to the clipboard. Select the link and copy it by hand.');
    }
  }

  async function handleRevoke(link: ShareLink) {
    setRevokingId(link.id);
    setError(null);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/share?id=${encodeURIComponent(link.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error?.message ?? 'Failed to revoke link');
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
    <section
      aria-label="Share link"
      className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)] p-5"
    >
      <div className="mb-4 flex items-center gap-2">
        <Link2 className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
        <h2 className="text-[13px] font-semibold text-[var(--ink-1)]">Share link</h2>
      </div>

      {error && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-2.5">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
          <span className="text-xs text-[var(--ink-2)]">{error}</span>
        </div>
      )}

      <div className="mb-5 space-y-2.5">
        <ExpiryPicker value={expiry} onChange={setExpiry} disabled={isCreating} idPrefix="share-card" />
        <Button
          variant="accent"
          size="sm"
          onClick={handleCreate}
          disabled={isCreating || !parsedExpiry.ok}
          className="gap-1.5"
        >
          <Plus className="h-3 w-3" />
          {isCreating ? 'Creating…' : 'Create link'}
        </Button>
        <p className="text-[11px] text-[var(--ink-4)]">
          Anyone with a link can view the shared page. For security, a link&apos;s URL is shown only when it is created.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">Active links</p>
        {isLoading ? (
          <p className="text-sm text-[var(--ink-3)]">Loading…</p>
        ) : links.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface-0)] px-3 py-5 text-center text-[13px] text-[var(--ink-3)]">
            No active links yet. Create one above to share this recording.
          </p>
        ) : (
          <ul className="space-y-2">
            {links.map((link) => {
              const url = createdUrls[link.id];
              return (
                <li
                  key={link.id}
                  data-testid="share-link-row"
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface-0)] p-2.5"
                >
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate font-v2-mono text-[11.5px] text-[var(--ink-2)]">
                      {url ?? 'Share link · URL hidden'}
                    </code>
                    {url && (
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
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={revokingId === link.id}
                      onClick={() => handleRevoke(link)}
                      aria-label="Revoke link"
                      className="shrink-0 px-2 text-[var(--danger)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--ink-4)]">
                    {formatExpiryDate(link.expiresAt)} · created {new Date(link.createdAt).toLocaleDateString()}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
