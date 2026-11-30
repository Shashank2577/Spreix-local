'use client';

/**
 * Export menu for the recording header: transcript, minutes of meeting, the
 * full pack, and an emailed digest. Every file comes from
 * GET /api/export/[recordingId]?format=… (owner-only, 404 for anyone else);
 * the digest is POST /api/recordings/[id]/send-digest (owner's copy).
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useCallback, useState } from 'react';
import { AlertCircle, Check, Download, FileText, Loader2, Mail, Package } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/v2/dropdown-menu';

interface ExportOption {
  /** `format=` value understood by /api/export/[recordingId]. */
  format: string;
  label: string;
  /** What the failure sentence calls it: "Couldn't prepare the {noun}." */
  noun: string;
}

const TRANSCRIPT: ExportOption[] = [
  { format: 'transcript-txt', label: 'Transcript (.txt)', noun: 'transcript' },
  { format: 'transcript-docx', label: 'Transcript (.docx)', noun: 'transcript' },
  { format: 'transcript-md', label: 'Transcript (.md)', noun: 'transcript' },
];
const MINUTES: ExportOption[] = [
  { format: 'docx', label: 'Minutes (.docx)', noun: 'minutes' },
  { format: 'pdf', label: 'Minutes (.pdf)', noun: 'minutes' },
  { format: 'markdown', label: 'Minutes (.md)', noun: 'minutes' },
];
const PACK: ExportOption = { format: 'pack', label: 'Full pack (.zip)', noun: 'pack' };

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; text: string }
  | { kind: 'done'; text: string }
  | { kind: 'error'; text: string };

async function readError(res: Response): Promise<string | null> {
  try {
    const body = await res.json();
    const raw = body?.error;
    return (typeof raw === 'string' ? raw : raw?.message) ?? null;
  } catch {
    return null;
  }
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

export function ExportMenu({ recordingId }: { recordingId: string }) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const busy = status.kind === 'busy';

  const download = useCallback(
    async (option: ExportOption) => {
      setStatus({ kind: 'busy', text: `Preparing ${option.noun}…` });
      try {
        const res = await spreixFetch(`/api/export/${recordingId}?format=${option.format}`);
        if (!res.ok) {
          const reason =
            res.status === 404
              ? option.noun === 'transcript'
                ? 'This recording has no transcript yet.'
                : 'This recording was not found.'
              : (await readError(res)) ?? `The server answered ${res.status}.`;
          throw new Error(reason);
        }
        const blob = await res.blob();
        const disposition = res.headers.get('Content-Disposition') || '';
        const named = /filename="([^"]+)"/.exec(disposition)?.[1];
        saveBlob(blob, named || `export.${option.format}`);
        setStatus({ kind: 'done', text: `Downloaded ${option.label}.` });
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'The connection dropped.';
        setStatus({
          kind: 'error',
          text: `Couldn't prepare the ${option.noun}. ${reason} Try again, or reload the page if it keeps failing.`,
        });
      }
    },
    [recordingId],
  );

  const sendDigest = useCallback(async () => {
    setStatus({ kind: 'busy', text: 'Sending digest…' });
    try {
      const res = await spreixFetch(`/api/recordings/${recordingId}/send-digest`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const reason =
          body?.code === 'QUOTA_EXCEEDED'
            ? 'Your monthly AI action limit is reached. Upgrade your plan or wait for the next cycle.'
            : (typeof body?.error === 'string' ? body.error : body?.error?.message) ?? `The server answered ${res.status}.`;
        throw new Error(reason);
      }
      const to: string | undefined = body?.data?.to;
      setStatus({ kind: 'done', text: to ? `Digest sent to ${to}.` : 'Digest sent.' });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'The connection dropped.';
      setStatus({ kind: 'error', text: `Couldn't send the digest. ${reason} Try again in a moment.` });
    }
  }, [recordingId]);

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            className="gap-1.5"
            style={{
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              color: 'var(--ink-1)',
              borderRadius: 'var(--r-md)',
              fontFamily: 'var(--font-v2-sans)',
              fontSize: '12.5px',
            }}
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            Export
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56 max-w-[calc(100vw-32px)]">
          <DropdownMenuLabel className="text-[11px] font-medium text-[var(--ink-3)]">Transcript</DropdownMenuLabel>
          {TRANSCRIPT.map((o) => (
            <DropdownMenuItem key={o.format} onSelect={() => void download(o)} className="gap-2">
              <FileText size={14} />
              {o.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-[11px] font-medium text-[var(--ink-3)]">Minutes of meeting</DropdownMenuLabel>
          {MINUTES.map((o) => (
            <DropdownMenuItem key={o.format} onSelect={() => void download(o)} className="gap-2">
              <FileText size={14} />
              {o.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void download(PACK)} className="gap-2">
            <Package size={14} />
            {PACK.label}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void sendDigest()} className="gap-2">
            <Mail size={14} />
            Email digest to me
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {status.kind === 'busy' && (
        <span role="status" className="flex items-center gap-1.5 text-[12px] text-[var(--ink-2)]">
          {status.text}
        </span>
      )}
      {status.kind === 'done' && (
        <span role="status" className="flex items-center gap-1.5 text-[12px] text-[var(--positive)]">
          <Check size={13} className="shrink-0" />
          {status.text}
        </span>
      )}
      {status.kind === 'error' && (
        <span
          role="alert"
          className="flex min-w-0 basis-full items-start gap-1.5 text-[12px] text-[var(--danger)]"
        >
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          <span className="min-w-0 break-words">{status.text}</span>
        </span>
      )}
    </div>
  );
}
