'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  X,
  Loader2,
  FolderKanban,
  Check,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { showError, showSuccess } from '@/lib/errors/client';
import type { ErrorCode } from '@/lib/errors/codes';

interface Project {
  id: string;
  name: string;
  color: string | null;
}

interface AssignToProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  recordingId: string;
  recordingTitle: string | null;
  currentProjectId: string | null;
  currentProjectName?: string | null;
  onSuccess?: () => void;
}

export function AssignToProjectModal({
  isOpen,
  onClose,
  recordingId,
  recordingTitle,
  currentProjectId,
  currentProjectName,
  onSuccess,
}: AssignToProjectModalProps) {
  const queryClient = useQueryClient();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(currentProjectId);
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');

  // Fetch projects
  const { data: projectsData, isLoading: isLoadingProjects } = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const res = await spreixFetch('/api/projects');
      if (!res.ok) throw new Error('Failed to fetch projects');
      return res.json();
    },
    enabled: isOpen,
  });

  const projects: Project[] = projectsData?.data || [];

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedProjectId(currentProjectId);
      setShowNewProject(false);
      setNewProjectName('');
    }
  }, [isOpen, currentProjectId]);

  // Create project mutation
  const createProjectMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await spreixFetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Failed to create project');
      }

      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      setSelectedProjectId(data.data?.id || data.id);
      setNewProjectName('');
      setShowNewProject(false);
    },
    onError: (error: Error) => {
      showError({
        code: 'E3301' as ErrorCode,
        message: error.message,
      });
    },
  });

  // Assign to project mutation
  const assignMutation = useMutation({
    mutationFn: async (projectId: string | null) => {
      const res = await spreixFetch(`/api/recordings/${recordingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Failed to update recording');
      }

      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recordings'] });
      queryClient.invalidateQueries({ queryKey: ['recording', recordingId] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      showSuccess(
        selectedProjectId
          ? 'Recording assigned to project'
          : 'Recording removed from project'
      );
      onSuccess?.();
      onClose();
    },
    onError: (error: Error) => {
      showError({
        code: 'E3201' as ErrorCode,
        message: error.message,
      });
    },
  });

  const handleCreateProject = () => {
    if (!newProjectName.trim()) return;
    createProjectMutation.mutate(newProjectName.trim());
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    assignMutation.mutate(selectedProjectId);
  };

  const handleRemoveFromProject = () => {
    setSelectedProjectId(null);
    assignMutation.mutate(null);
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
                <FolderKanban className="h-5 w-5 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                  Assign to Project
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 truncate max-w-[200px]">
                  {recordingTitle || 'Untitled Recording'}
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

          {/* Content */}
          <form onSubmit={handleSubmit} className="p-4 space-y-4">
            {/* Current project indicator */}
            {currentProjectId && currentProjectName && (
              <div className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-zinc-900 rounded-lg">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-zinc-500 dark:text-zinc-400">
                    Currently in:
                  </span>
                  <span className="text-sm font-medium text-zinc-900 dark:text-white">
                    {currentProjectName}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRemoveFromProject}
                  disabled={assignMutation.isPending}
                  className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
                >
                  <Trash2 className="h-4 w-4 mr-1" />
                  Remove
                </Button>
              </div>
            )}

            {/* Project list */}
            <div>
              <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                Select Project
              </label>

              {isLoadingProjects ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-primary-500" />
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {projects.map((project) => (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => setSelectedProjectId(project.id)}
                      className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                        selectedProjectId === project.id
                          ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                          : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div
                        className="h-8 w-8 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: `${project.color || '#3B82F6'}20` }}
                      >
                        <FolderKanban
                          className="h-4 w-4"
                          style={{ color: project.color || '#3B82F6' }}
                        />
                      </div>
                      <span className="flex-1 text-left text-sm font-medium text-zinc-900 dark:text-white">
                        {project.name}
                      </span>
                      {selectedProjectId === project.id && (
                        <Check className="h-4 w-4 text-primary-500" />
                      )}
                    </button>
                  ))}

                  {projects.length === 0 && !showNewProject && (
                    <p className="text-sm text-zinc-500 text-center py-4">
                      No projects yet. Create one to get started.
                    </p>
                  )}
                </div>
              )}

              {/* Create new project */}
              {showNewProject ? (
                <div className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="Project name"
                    className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                    autoFocus
                  />
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleCreateProject}
                    disabled={createProjectMutation.isPending}
                  >
                    {createProjectMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      'Create'
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setShowNewProject(false);
                      setNewProjectName('');
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNewProject(true)}
                  className="mt-3 flex items-center gap-2 text-sm text-primary-600 hover:text-primary-700 dark:text-primary-400"
                >
                  <Plus className="h-4 w-4" />
                  Create new project
                </button>
              )}
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-700">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={
                  assignMutation.isPending ||
                  selectedProjectId === currentProjectId
                }
              >
                {assignMutation.isPending && (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                )}
                {selectedProjectId ? 'Assign to Project' : 'Save'}
              </Button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

export default AssignToProjectModal;
