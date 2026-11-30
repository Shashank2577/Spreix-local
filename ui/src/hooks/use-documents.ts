'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '@/lib/api-client';
import type { DocumentRow } from '@/components/v2/documents';

interface Options {
  projectId?: string | null;
  /** Poll interval (ms) for extraction-status updates. 0 disables. */
  pollMs?: number;
}

export function useDocuments({ projectId, pollMs = 5000 }: Options = {}) {
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOnce = useCallback(async () => {
    try {
      const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
      const res = await apiGet<{ documents: DocumentRow[] }>(`/api/documents${qs}`);
      setDocuments(res.documents);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void fetchOnce();
    if (!pollMs) return;
    // Only poll while there are pending/extracting docs to watch.
    const id = setInterval(() => {
      setDocuments((prev) => {
        if (prev.some((d) => d.extractionStatus === 'pending' || d.extractionStatus === 'extracting')) {
          void fetchOnce();
        }
        return prev;
      });
    }, pollMs);
    return () => clearInterval(id);
  }, [fetchOnce, pollMs]);

  const addLocal = useCallback((doc: DocumentRow) => {
    setDocuments((prev) => [doc, ...prev.filter((d) => d.id !== doc.id)]);
  }, []);

  const removeLocal = useCallback((id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  }, []);

  return { documents, isLoading, error, refresh: fetchOnce, addLocal, removeLocal };
}
