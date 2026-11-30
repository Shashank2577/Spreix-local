'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { FileText, Trash2, Clock, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/v2/badge';
import { Button } from '@/components/ui/v2/button';
import { apiDelete } from '@/lib/api-client';

export interface DocumentRow {
  id: string;
  name: string;
  description?: string | null;
  mimeType: string;
  sizeBytes: number;
  projectId: string | null;
  extractionStatus: string;
  characterCount?: number | null;
  createdAt: string;
}

interface Props {
  documents: DocumentRow[];
  onDeleted: (id: string) => void;
  hrefBuilder?: (id: string) => string;
  emptyHint?: React.ReactNode;
}

function statusBadge(status: string) {
  switch (status) {
    case 'ready':
      return (
        <Badge variant="default" className="gap-1 bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-3 w-3" /> ready
        </Badge>
      );
    case 'extracting':
      return (
        <Badge variant="info" className="gap-1">
          <Loader2 className="h-3 w-3 animate-spin" /> extracting
        </Badge>
      );
    case 'failed':
      return (
        <Badge variant="danger" className="gap-1">
          <AlertCircle className="h-3 w-3" /> failed
        </Badge>
      );
    case 'pending':
    default:
      return (
        <Badge variant="outline" className="gap-1 text-gray-600">
          <Clock className="h-3 w-3" /> pending
        </Badge>
      );
  }
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentList({ documents, onDeleted, hrefBuilder, emptyHint }: Props) {
  const handleDelete = useCallback(
    async (id: string) => {
      if (!confirm('Delete this document?')) return;
      try {
        await apiDelete(`/api/documents/${id}`);
        onDeleted(id);
      } catch (e) {
        alert(e instanceof Error ? e.message : 'Delete failed');
      }
    },
    [onDeleted],
  );

  if (documents.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 px-6 py-10 text-center text-sm text-gray-600">
        {emptyHint ?? 'No documents yet. Upload one to get started.'}
      </div>
    );
  }

  return (
    <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200">
      {documents.map((d) => {
        const href = hrefBuilder ? hrefBuilder(d.id) : `/v2/documents/${d.id}`;
        return (
          <li key={d.id} className="flex items-center justify-between px-4 py-3 hover:bg-gray-50">
            <Link href={href} className="flex min-w-0 items-center gap-3">
              <FileText className="h-5 w-5 flex-shrink-0 text-gray-400" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-gray-900">{d.name}</p>
                <p className="text-xs text-gray-500">
                  {humanSize(d.sizeBytes)} · {new Date(d.createdAt).toLocaleDateString()}
                  {d.characterCount ? ` · ${d.characterCount.toLocaleString()} chars` : ''}
                </p>
              </div>
            </Link>
            <div className="flex items-center gap-3">
              {statusBadge(d.extractionStatus)}
              <Button
                variant="ghost"
                size="sm"
                aria-label="delete"
                onClick={() => handleDelete(d.id)}
              >
                <Trash2 className="h-4 w-4 text-gray-400 hover:text-red-500" />
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
