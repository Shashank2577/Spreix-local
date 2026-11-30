'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  X,
  Loader2,
  FolderKanban,
  Video,
  CheckSquare,
  Lightbulb,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface Project {
  id: string;
  name: string;
  color: string | null;
  workstreams?: Workstream[];
}

interface Workstream {
  id: string;
  name: string;
  color: string | null;
}

interface Recording {
  id: string;
  title: string | null;
  platform: string | null;
  taskCount?: number;
  insightCount?: number;
  highlightCount?: number;
}

interface BulkAssignModalProps {
  isOpen: boolean;
  onClose: () => void;
  recording: Recording | null;
  onSuccess?: () => void;
}

export function BulkAssignModal({
  isOpen,
  onClose,
  recording,
  onSuccess,
}: BulkAssignModalProps) {
  const queryClient = useQueryClient();
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedWorkstreamId, setSelectedWorkstreamId] = useState<string>('');
  const [includeTasks, setIncludeTasks] = useState(true);
  const [includeInsights, setIncludeInsights] = useState(true);
  const [includeHighlights, setIncludeHighlights] = useState(true);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Fetch projects
  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const res = await spreixFetch('/api/projects');
      if (!res.ok) throw new Error('Failed to fetch projects');
      return res.json();
    },
    enabled: isOpen,
  });

  // Fetch workstreams for selected project
  const { data: workstreamsData } = useQuery({
    queryKey: ['workstreams', selectedProjectId],
    queryFn: async () => {
      const res = await spreixFetch(`/api/workstreams?projectId=${selectedProjectId}`);
      if (!res.ok) throw new Error('Failed to fetch workstreams');
      return res.json();
    },
    enabled: !!selectedProjectId && isOpen,
  });

  const projects: Project[] = projectsData?.data || [];
  const workstreams: Workstream[] = workstreamsData?.data || [];

  // Bulk assign mutation
  const bulkAssignMutation = useMutation({
    mutationFn: async () => {
      if (!recording) throw new Error('No recording selected');

      const itemTypes: string[] = [];
      if (includeTasks) itemTypes.push('task');
      if (includeInsights) itemTypes.push('insight');
      if (includeHighlights) itemTypes.push('highlight');

      const res = await spreixFetch('/api/bulk-assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordingId: recording.id,
          projectId: selectedProjectId || undefined,
          workstreamId: selectedWorkstreamId || undefined,
          itemTypes,
        }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Failed to bulk assign');
      }

      return res.json();
    },
    onSuccess: (data) => {
      setSuccessMessage(`Successfully assigned ${data.counts.total} items!`);
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['saved-items'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      onSuccess?.();

      // Auto close after 2 seconds
      setTimeout(() => {
        onClose();
        setSuccessMessage(null);
      }, 2000);
    },
  });

  // Reset form when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedProjectId('');
      setSelectedWorkstreamId('');
      setIncludeTasks(true);
      setIncludeInsights(true);
      setIncludeHighlights(true);
      setSuccessMessage(null);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    bulkAssignMutation.mutate();
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="w-full max-w-md rounded-xl bg-white shadow-xl dark:bg-zinc-800"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 p-4 dark:border-zinc-700">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900/30">
                <Video className="h-5 w-5 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                  Bulk Assign to Project
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Move all items from this recording
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-300"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Success State */}
          {successMessage && (
            <div className="p-6 text-center">
              <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto mb-3" />
              <p className="text-lg font-medium text-zinc-900 dark:text-white">{successMessage}</p>
            </div>
          )}

          {/* Form */}
          {!successMessage && (
            <form onSubmit={handleSubmit} className="p-4 space-y-4">
              {/* Recording Info */}
              {recording && (
                <div className="p-3 bg-zinc-50 dark:bg-zinc-900 rounded-lg">
                  <p className="font-medium text-zinc-900 dark:text-white">
                    {recording.title || 'Untitled Recording'}
                  </p>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    {recording.platform}
                  </p>
                </div>
              )}

              {/* Item Type Selection */}
              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                  Items to Include
                </label>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeTasks}
                      onChange={(e) => setIncludeTasks(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <CheckSquare className="h-4 w-4 text-primary-500" />
                    <span className="text-sm text-zinc-700 dark:text-zinc-300">Tasks</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeInsights}
                      onChange={(e) => setIncludeInsights(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <Lightbulb className="h-4 w-4 text-amber-500" />
                    <span className="text-sm text-zinc-700 dark:text-zinc-300">Insights</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeHighlights}
                      onChange={(e) => setIncludeHighlights(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <Sparkles className="h-4 w-4 text-purple-500" />
                    <span className="text-sm text-zinc-700 dark:text-zinc-300">Highlights</span>
                  </label>
                </div>
              </div>

              {/* Project Selection */}
              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  <FolderKanban className="h-4 w-4 inline mr-1" />
                  Project *
                </label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => {
                    setSelectedProjectId(e.target.value);
                    setSelectedWorkstreamId('');
                  }}
                  required
                  className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-2 text-zinc-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                >
                  <option value="">Select a project...</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Workstream Selection (optional) */}
              {selectedProjectId && workstreams.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Workstream (optional)
                  </label>
                  <select
                    value={selectedWorkstreamId}
                    onChange={(e) => setSelectedWorkstreamId(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-2 text-zinc-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                  >
                    <option value="">No workstream</option>
                    {workstreams.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-700">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!selectedProjectId || bulkAssignMutation.isPending || (!includeTasks && !includeInsights && !includeHighlights)}
                >
                  {bulkAssignMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Assign All
                </Button>
              </div>

              {bulkAssignMutation.error && (
                <p className="text-sm text-red-600 dark:text-red-400">
                  {(bulkAssignMutation.error as Error).message}
                </p>
              )}
            </form>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

export default BulkAssignModal;
