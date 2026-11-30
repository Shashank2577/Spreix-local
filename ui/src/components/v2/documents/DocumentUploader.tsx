'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useCallback, useRef, useState } from 'react';
import { Upload, Loader2, X } from 'lucide-react';
import { apiPost, ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/v2/button';

interface Props {
  projectId?: string | null;
  sourceRecordingId?: string | null;
  onUploaded: (doc: UploadedDoc) => void;
  className?: string;
}

export interface UploadedDoc {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  projectId: string | null;
  extractionStatus: string;
  createdAt: string;
}

const ACCEPT = [
  '.pdf',
  '.docx',
  '.doc',
  '.txt',
  '.md',
  '.html',
  '.json',
  '.pptx',
].join(',');

export function DocumentUploader({
  projectId,
  sourceRecordingId,
  onUploaded,
  className,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<'idle' | 'uploading'>('idle');

  const upload = useCallback(
    async (file: File) => {
      setError(null);
      setProgress('uploading');
      setPending(file);
      try {
        const form = new FormData();
        form.append('file', file);
        if (projectId) form.append('projectId', projectId);
        if (sourceRecordingId) form.append('sourceRecordingId', sourceRecordingId);

        const res = await spreixFetch('/api/documents', {
          method: 'POST',
          body: form,
          credentials: 'same-origin',
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new ApiClientError(
            body?.error ?? `${res.status} ${res.statusText}`,
            res.status,
            body,
            '/api/documents',
          );
        }
        const { document } = (await res.json()) as { document: UploadedDoc };
        onUploaded(document);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Upload failed');
      } finally {
        setProgress('idle');
        setPending(null);
        if (inputRef.current) inputRef.current.value = '';
      }
    },
    [onUploaded, projectId, sourceRecordingId],
  );

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const file = e.dataTransfer.files?.[0];
      if (file) void upload(file);
    },
    [upload],
  );

  return (
    <div className={className}>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className="rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 px-6 py-8 text-center hover:border-gray-400 transition-colors"
      >
        {progress === 'uploading' ? (
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="h-6 w-6 animate-spin text-gray-500" />
            <p className="text-sm text-gray-600">Uploading {pending?.name}…</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Upload className="h-6 w-6 text-gray-500" />
            <p className="text-sm text-gray-700">
              Drag a file here, or
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
            >
              choose a file
            </Button>
            <p className="text-xs text-gray-500">
              PDF, DOCX, PPTX, TXT, MD, HTML, JSON · up to 50 MB
            </p>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
          }}
        />
      </div>
      {error && (
        <div className="mt-2 flex items-center justify-between rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-500 hover:text-red-700"
            aria-label="dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
