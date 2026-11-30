'use client';

/**
 * Push-to-connector dialog (roadmap 32 · I2 Slack / I3 Notion).
 *
 * Lists targets for the chosen provider (GET /api/recordings/[id]/push)
 * and posts the recap (POST …/push). Rendered from the recording header's
 * "More" menu. Dialog chrome reuses the v2 dialog primitives; content is
 * deliberately minimal: provider tabs, target list, push button, result
 * link.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/v2/dialog';
import { Button } from '@/components/ui/v2/button';
import { ExternalLink, Loader2, MessageSquare, FileText } from 'lucide-react';

interface PushDialogProps {
  recordingId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const PROVIDERS = [
  { id: 'slack', label: 'Slack channel', Icon: MessageSquare },
  { id: 'notion', label: 'Notion database', Icon: FileText },
] as const;

type ProviderId = (typeof PROVIDERS)[number]['id'];

interface Target {
  id: string;
  name: string;
}

export function PushDialog({ recordingId, open, onOpenChange }: PushDialogProps) {
  const [provider, setProvider] = useState<ProviderId>('slack');
  const [targets, setTargets] = useState<Target[] | null>(null);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>('');
  const [pushing, setPushing] = useState(false);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchTargets = useCallback(async () => {
    setTargets(null);
    setTargetsError(null);
    setSelected('');
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/push?provider=${provider}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Failed to load targets');
      setTargets(body.targets ?? []);
    } catch (e) {
      setTargetsError(e instanceof Error ? e.message : 'Unknown error');
      setTargets([]);
    }
  }, [provider, recordingId]);

  useEffect(() => {
    if (open) fetchTargets();
  }, [open, fetchTargets]);

  useEffect(() => {
    if (!open) {
      setResultUrl(null);
      setError(null);
    }
  }, [open]);

  async function push() {
    if (!selected || pushing) return;
    setPushing(true);
    setError(null);
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, target: selected }),
      });
      const body = await res.json();
      // A 402 (aiAction quota exceeded, roadmap 32 · I4) returns
      // { error: string, quota: {...} } — a plain string, not { message }.
      if (!res.ok) {
        throw new Error(
          typeof body?.error === 'string' ? body.error : body?.error?.message ?? 'Push failed',
        );
      }
      setResultUrl(body.url ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setPushing(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[var(--ink-1)]" style={{ fontFamily: 'var(--font-v2-sans)' }}>
            Send recap
          </DialogTitle>
        </DialogHeader>

        {resultUrl !== null ? (
          <div className="space-y-4 py-2">
            <p className="text-sm text-[var(--ink-2)]">Recap sent.</p>
            {resultUrl && (
              <a
                href={resultUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-[var(--accent)] hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open in {provider === 'slack' ? 'Slack' : 'Notion'}
              </a>
            )}
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        ) : (
          <div className="space-y-4 py-1">
            {/* Provider picker */}
            <div className="flex gap-2">
              {PROVIDERS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProvider(id)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    provider === id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {/* Target list */}
            {targetsError ? (
              <p className="text-[13px] text-[var(--danger)]">{targetsError}</p>
            ) : targets === null ? (
              <div className="flex items-center gap-2 py-4 text-sm text-[var(--ink-3)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading targets…
              </div>
            ) : targets.length === 0 ? (
              <p className="py-4 text-sm text-[var(--ink-3)]">No targets found.</p>
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto" aria-label="Push targets">
                {targets.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(t.id)}
                      className={`w-full truncate rounded-lg border px-3 py-2 text-left text-[13px] transition-colors ${
                        selected === t.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-1)]'
                          : 'border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                      }`}
                    >
                      {t.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {error && <p className="text-[13px] text-[var(--danger)]">{error}</p>}

            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button size="sm" disabled={!selected || pushing} onClick={push}>
                {pushing ? 'Sending…' : 'Send recap'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
