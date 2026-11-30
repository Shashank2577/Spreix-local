'use client';

/**
 * V2 Upload dialog — audio/video file upload from the Library (spec 24 §F2).
 *
 * Endpoint (existing, unchanged shape):
 *   POST /api/recordings/upload  (multipart) → 201 { data: { id } }
 *   402 { error, code: 'QUOTA_EXCEEDED', quota: { upgradeUrl } } when the
 *   org's monthly meeting/meeting-hours quota is exhausted.
 *
 * Files upload sequentially through a visible queue (queued → uploading %
 * → processing → done/error); the pipeline itself is async server-side, so
 * "processing" here just means "uploaded, analysis queued".
 */

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/v2/dialog';
import { Button } from '@/components/ui/v2/button';
import { useUploadMaxMb } from '@/hooks/use-public-config';
import { cn } from '@/lib/utils';

// Mirrors the server-side lists in /api/recordings/upload (size cap: UPLOAD_MAX_MB).
const ACCEPTED_FILE_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-msvideo',
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
];


type QueueStatus = 'queued' | 'uploading' | 'processing' | 'error';

interface QueueItem {
  id: string;
  file: File;
  title: string;
  status: QueueStatus;
  progress: number;
  error?: string;
  upgradeUrl?: string;
  recordingId?: string;
}

interface UploadDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/** Multipart POST with real upload progress (fetch can't report it). */
function uploadOne(
  file: File,
  title: string,
  onProgress: (pct: number) => void,
): Promise<{ recordingId: string }> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('title', title);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/recordings/upload');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error body */
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        const data = body.data as { id?: string } | undefined;
        const recordingId = data?.id ?? (body.id as string | undefined);
        if (recordingId) {
          resolve({ recordingId });
        } else {
          reject(new Error('Upload succeeded but no recording id was returned'));
        }
        return;
      }
      const message =
        (body.error as { message?: string } | undefined)?.message ||
        (typeof body.error === 'string' && body.error) ||
        `Upload failed (HTTP ${xhr.status})`;
      const error = new Error(message) as Error & { upgradeUrl?: string };
      if (body.code === 'QUOTA_EXCEEDED') {
        error.upgradeUrl = (body.quota as { upgradeUrl?: string } | undefined)?.upgradeUrl;
      }
      reject(error);
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(formData);
  });
}

export function UploadDialog({ isOpen, onClose }: UploadDialogProps) {
  const maxMb = useUploadMaxMb();
  const queryClient = useQueryClient();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const patchItem = useCallback((id: string, patch: Partial<QueueItem>) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  // Mirror of the queue for the async upload loop below — the loop must see
  // statuses patched mid-flight, not the snapshot from when it started.
  const queueRef = useRef<QueueItem[]>(queue);
  queueRef.current = queue;

  const addFiles = useCallback((files: FileList | File[]) => {
    const next: QueueItem[] = [];
    for (const file of Array.from(files)) {
      // Client-side gate (server re-validates): type + size.
      let error: string | undefined;
      if (!ACCEPTED_FILE_TYPES.includes(file.type)) {
        error = 'Unsupported file type. Please upload an audio or video file.';
      } else if (file.size > maxMb * 1024 * 1024) {
        error = `File is too large. Maximum size is ${maxMb}MB.`;
      }
      next.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        title: file.name.replace(/\.[^/.]+$/, ''),
        status: error ? 'error' : 'queued',
        progress: 0,
        error,
      });
    }
    if (next.length > 0) {
      setQueue((prev) => [...prev, ...next]);
    }
  }, [maxMb]);

  const runQueue = useCallback(async () => {
    setIsRunning(true);
    try {
      // Sequential on purpose — one multipart stream at a time keeps memory
      // flat on the Node runtime; the analysis pipeline is async anyway.
      for (;;) {
        const item = queueRef.current.find((q) => q.status === 'queued');
        if (!item) break;
        patchItem(item.id, { status: 'uploading', progress: 0 });
        try {
          const { recordingId } = await uploadOne(item.file, item.title, (pct) =>
            patchItem(item.id, { progress: pct }),
          );
          patchItem(item.id, { status: 'processing', progress: 100, recordingId });
          // New recording row → refresh library lists immediately.
          queryClient.invalidateQueries({ queryKey: ['recordings'] });
        } catch (err) {
          const error = err as Error & { upgradeUrl?: string };
          patchItem(item.id, { status: 'error', error: error.message, upgradeUrl: error.upgradeUrl });
        }
      }
    } finally {
      setIsRunning(false);
    }
  }, [patchItem, queryClient]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      if (e.dataTransfer.files?.length) {
        addFiles(e.dataTransfer.files);
      }
    },
    [addFiles],
  );

  const reset = useCallback(() => {
    setQueue([]);
    setDragActive(false);
  }, []);

  const doneCount = queue.filter((q) => q.status === 'processing').length;
  const errorCount = queue.filter((q) => q.status === 'error').length;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isRunning) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[var(--ink-1)]">
            <Upload className="h-4 w-4" />
            Upload recordings
          </DialogTitle>
          <DialogDescription className="text-[13px] text-[var(--ink-3)]">
            Add audio or video files — they&apos;re transcribed and analyzed like
            bot-joined meetings. MP4, WebM, MOV, MP3, M4A, WAV up to {maxMb}MB.
          </DialogDescription>
        </DialogHeader>

        {/* Drop zone / picker */}
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragActive(false);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={cn(
            'cursor-pointer rounded-lg border border-dashed p-6 text-center transition-colors',
            dragActive
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--line)] bg-[var(--surface-1)] hover:border-[var(--accent)]',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_TYPES.join(',')}
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <Upload className="mx-auto h-6 w-6 text-[var(--ink-4)]" />
          <p className="mt-2 text-[13px] font-medium text-[var(--ink-2)]">
            Drop files here or click to browse
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--ink-4)]">
            You can queue several — they upload one at a time.
          </p>
        </div>

        {/* Queue */}
        {queue.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              Queue · {doneCount}/{queue.length} uploaded
              {errorCount > 0 && ` · ${errorCount} failed`}
            </p>
            <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {queue.map((item) => (
                <li
                  key={item.id}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface-1)] p-2.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--ink-2)]">
                      {item.file.name}
                    </span>
                    <span className="shrink-0 text-[11px] text-[var(--ink-4)]">
                      {formatSize(item.file.size)}
                    </span>
                    {item.status === 'queued' && (
                      <span className="shrink-0 text-[11px] text-[var(--ink-4)]">Queued</span>
                    )}
                    {item.status === 'uploading' && (
                      <span className="shrink-0 text-[11px] text-[var(--accent)]">
                        {item.progress}%
                      </span>
                    )}
                    {item.status === 'processing' && (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
                    )}
                    {item.status === 'error' && (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                    )}
                    {!isRunning && (
                      <button
                        type="button"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() =>
                          setQueue((prev) => prev.filter((q) => q.id !== item.id))
                        }
                        className="shrink-0 rounded p-0.5 text-[var(--ink-4)] hover:text-[var(--ink-2)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Progress bar */}
                  {item.status === 'uploading' && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}

                  {/* Post-upload state */}
                  {item.status === 'processing' && item.recordingId && (
                    <p className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--ink-3)]">
                      Uploaded — analysis running in the background.
                      <Link
                        href={`/v2/recordings/${item.recordingId}`}
                        className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                        onClick={() => {
                          reset();
                          onClose();
                        }}
                      >
                        Open
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </p>
                  )}

                  {/* Per-file error */}
                  {item.status === 'error' && (
                    <div className="mt-1.5 flex items-start gap-2">
                      <p className="flex-1 text-[11px] text-[var(--danger)]">{item.error}</p>
                      {item.upgradeUrl && (
                        <Button variant="outline" size="sm" asChild className="shrink-0 px-2 py-0.5 text-[11px]">
                          <Link href={item.upgradeUrl}>Upgrade</Link>
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              reset();
              onClose();
            }}
            disabled={isRunning}
          >
            {queue.length > 0 && !isRunning ? 'Close' : 'Cancel'}
          </Button>
          <Button
            variant="accent"
            onClick={runQueue}
            disabled={isRunning || queue.every((q) => q.status !== 'queued')}
          >
            {isRunning ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <Upload className="h-3 w-3" />
                Upload {queue.filter((q) => q.status === 'queued').length || '' }
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
