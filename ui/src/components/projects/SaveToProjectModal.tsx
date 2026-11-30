'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  X,
  Loader2,
  FolderKanban,
  Plus,
  Check,
  ChevronRight,
  Layers,
  Calendar,
  Flag,
  FileText,
  AlertCircle,
  Video,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SpeechToTextButton } from '@/components/ui/speech-to-text-button';
import { showError } from '@/lib/errors/client';
import type { ErrorCode } from '@/lib/errors/codes';

const fetcher = (url: string) => spreixFetch(url).then(res => res.json());

export interface SaveItemData {
  projectId: string;
  workstreamId?: string;
  userTitle?: string;
  userNotes?: string;
  userPriority?: 'high' | 'medium' | 'low';
  userDueDate?: string;
  userStatus?: string;
}

interface MeetingContext {
  meetingTitle: string;
  timestamp?: number;
}

interface SaveToProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: SaveItemData) => Promise<void>;
  itemType: 'task' | 'insight' | 'highlight';
  itemTitle: string;
  itemDescription?: string;
  initialPriority?: string;
  initialDueDate?: string;
  meetingContext?: MeetingContext;
  userId: string;
}

const priorityColors = {
  high: 'bg-red-100 text-red-700 border-red-200',
  medium: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  low: 'bg-green-100 text-green-700 border-green-200',
};

const statusOptions = [
  { value: 'pending', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Done' },
];

export function SaveToProjectModal({
  isOpen,
  onClose,
  onSave,
  itemType,
  itemTitle,
  itemDescription,
  initialPriority,
  initialDueDate,
  meetingContext,
  userId,
}: SaveToProjectModalProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedWorkstreamId, setSelectedWorkstreamId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showNewWorkstream, setShowNewWorkstream] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newWorkstreamName, setNewWorkstreamName] = useState('');

  // Editable fields
  const [title, setTitle] = useState(itemTitle);
  const [notes, setNotes] = useState(itemDescription || '');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>(
    (initialPriority as 'high' | 'medium' | 'low') || 'medium'
  );
  const [dueDate, setDueDate] = useState(initialDueDate || '');
  const [status, setStatus] = useState('pending');

  // Step management
  const [step, setStep] = useState<'select' | 'details'>('select');

  const queryClient = useQueryClient();

  const { data: projectsData } = useQuery({
    queryKey: ['projects', userId],
    queryFn: () => fetcher(`/api/projects?userId=${userId}`),
    enabled: isOpen,
  });

  const { data: workstreamsData } = useQuery({
    queryKey: ['workstreams', selectedProjectId],
    queryFn: () => fetcher(`/api/workstreams?projectId=${selectedProjectId}`),
    enabled: !!selectedProjectId,
  });

  const projects = projectsData?.data || [];
  const workstreams = workstreamsData?.data || [];

  useEffect(() => {
    if (!isOpen) {
      setSelectedProjectId(null);
      setSelectedWorkstreamId(null);
      setShowNewProject(false);
      setShowNewWorkstream(false);
      setNewProjectName('');
      setNewWorkstreamName('');
      setStep('select');
      setTitle(itemTitle);
      setNotes(itemDescription || '');
      setPriority((initialPriority as 'high' | 'medium' | 'low') || 'medium');
      setDueDate(initialDueDate || '');
      setStatus('pending');
    }
  }, [isOpen, itemTitle, itemDescription, initialPriority, initialDueDate]);

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return;

    try {
      const res = await spreixFetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newProjectName }),
      });

      if (res.ok) {
        const project = await res.json();
        queryClient.invalidateQueries({ queryKey: ['projects', userId] });
        setSelectedProjectId(project.id);
        setNewProjectName('');
        setShowNewProject(false);
      } else {
        const data = await res.json();
        console.error('Failed to create project:', data);
        showError({
          code: data.error?.code || ('E3301' as ErrorCode),
          message: data.error?.message || data.message || 'Failed to create project',
          field: data.error?.field,
          details: data.error?.details,
        });
      }
    } catch (err) {
      console.error('Failed to create project:', err);
      showError({
        code: 'E5001' as ErrorCode,
        message: 'Network error: Failed to create project',
      });
    }
  };

  const handleCreateWorkstream = async () => {
    if (!newWorkstreamName.trim() || !selectedProjectId) return;

    try {
      const res = await spreixFetch('/api/workstreams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: selectedProjectId,
          name: newWorkstreamName,
        }),
      });

      if (res.ok) {
        const workstream = await res.json();
        queryClient.invalidateQueries({ queryKey: ['workstreams', selectedProjectId] });
        setSelectedWorkstreamId(workstream.id);
        setNewWorkstreamName('');
        setShowNewWorkstream(false);
      } else {
        const data = await res.json();
        console.error('Failed to create workstream:', data);
        showError({
          code: data.error?.code || ('E3001' as ErrorCode),
          message: data.error?.message || data.message || 'Failed to create workstream',
          field: data.error?.field,
          details: data.error?.details,
        });
      }
    } catch (err) {
      console.error('Failed to create workstream:', err);
      showError({
        code: 'E5001' as ErrorCode,
        message: 'Network error: Failed to create workstream',
      });
    }
  };

  const handleSave = async () => {
    if (!selectedProjectId) return;

    setIsSaving(true);
    try {
      await onSave({
        projectId: selectedProjectId,
        workstreamId: selectedWorkstreamId || undefined,
        userTitle: title,
        userNotes: notes,
        userPriority: priority,
        userDueDate: dueDate || undefined,
        userStatus: status,
      });
      onClose();
    } catch (err) {
      console.error('Failed to save:', err);
      showError({
        code: 'E3901' as ErrorCode,
        message: err instanceof Error ? err.message : 'Failed to save item',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl rounded-xl bg-white p-6 shadow-xl dark:bg-zinc-900 max-h-[90vh] overflow-y-auto"
        >
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                {step === 'select' ? 'Save to Project' : 'Edit Details'}
              </h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                <Badge variant="default" className="mr-2">{itemType}</Badge>
                {itemTitle.slice(0, 40)}{itemTitle.length > 40 ? '...' : ''}
              </p>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
          </div>

          {/* Meeting Source Context */}
          {meetingContext && (
            <div className="mb-4 rounded-lg bg-primary-50 dark:bg-primary-950/30 border border-primary-200 dark:border-primary-800 p-3">
              <div className="flex items-center gap-2 text-sm">
                <Video className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                <span className="text-primary-700 dark:text-primary-300 font-medium">
                  From meeting:
                </span>
                <span className="text-primary-600 dark:text-primary-400">
                  {meetingContext.meetingTitle}
                </span>
                {meetingContext.timestamp !== undefined && meetingContext.timestamp > 0 && (
                  <span className="text-primary-500 dark:text-primary-500 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {Math.floor(meetingContext.timestamp / 60)}:{String(meetingContext.timestamp % 60).padStart(2, '0')}
                  </span>
                )}
              </div>
            </div>
          )}

          {step === 'select' ? (
            <>
              {/* Step 1: Select Project */}
              <div className="mb-4">
                <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2 flex items-center gap-2">
                  <FolderKanban className="h-4 w-4" />
                  Select Project
                </h3>

                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {projects.map((project: { id: string; name: string; color?: string }) => (
                    <button
                      key={project.id}
                      onClick={() => {
                        setSelectedProjectId(project.id);
                        setSelectedWorkstreamId(null);
                      }}
                      className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors ${selectedProjectId === project.id
                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                        : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'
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

                {/* Create new project */}
                {showNewProject ? (
                  <div className="mt-3 flex gap-2">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        value={newProjectName}
                        onChange={(e) => setNewProjectName(e.target.value)}
                        placeholder="Project name"
                        className="w-full rounded-lg border border-zinc-300 px-3 py-2 pr-10 text-sm dark:border-zinc-600 dark:bg-zinc-800"
                        autoFocus
                      />
                      <div className="absolute right-2 top-1/2 -translate-y-1/2">
                        <SpeechToTextButton
                          onTranscript={(transcript) => setNewProjectName(prev => prev ? `${prev} ${transcript}` : transcript)}
                          size="sm"
                        />
                      </div>
                    </div>
                    <Button variant="primary" size="sm" onClick={handleCreateProject}>
                      Create
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowNewProject(false)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowNewProject(true)}
                    className="mt-3 flex items-center gap-2 text-sm text-primary-600 hover:text-primary-700 dark:text-primary-400"
                  >
                    <Plus className="h-4 w-4" />
                    Create new project
                  </button>
                )}
              </div>

              {/* Step 2: Select Workstream (optional) */}
              {selectedProjectId && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="mb-4"
                >
                  <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2 flex items-center gap-2">
                    <Layers className="h-4 w-4" />
                    Select Workstream <span className="text-zinc-400">(optional)</span>
                  </h3>

                  <div className="space-y-2 max-h-36 overflow-y-auto">
                    {workstreams.map((ws: { id: string; name: string; _count?: { savedItems?: number } }) => (
                      <button
                        key={ws.id}
                        onClick={() => setSelectedWorkstreamId(
                          selectedWorkstreamId === ws.id ? null : ws.id
                        )}
                        className={`w-full flex items-center gap-3 p-2 rounded-lg border transition-colors ${selectedWorkstreamId === ws.id
                          ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                          : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'
                          }`}
                      >
                        <ChevronRight className="h-4 w-4 text-zinc-400" />
                        <span className="flex-1 text-left text-sm text-zinc-700 dark:text-zinc-300">
                          {ws.name}
                        </span>
                        <span className="text-xs text-zinc-400">
                          {ws._count?.savedItems || 0} items
                        </span>
                        {selectedWorkstreamId === ws.id && (
                          <Check className="h-4 w-4 text-primary-500" />
                        )}
                      </button>
                    ))}

                    {workstreams.length === 0 && !showNewWorkstream && (
                      <p className="text-xs text-zinc-500 text-center py-2">
                        No workstreams yet (e.g., Roadmap, Architecture, Future Plans)
                      </p>
                    )}
                  </div>

                  {/* Create new workstream */}
                  {showNewWorkstream ? (
                    <div className="mt-2 flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={newWorkstreamName}
                          onChange={(e) => setNewWorkstreamName(e.target.value)}
                          placeholder="e.g., Roadmap, Architecture"
                          className="w-full rounded-lg border border-zinc-300 px-3 py-2 pr-10 text-sm dark:border-zinc-600 dark:bg-zinc-800"
                          autoFocus
                        />
                        <div className="absolute right-2 top-1/2 -translate-y-1/2">
                          <SpeechToTextButton
                            onTranscript={(transcript) => setNewWorkstreamName(prev => prev ? `${prev} ${transcript}` : transcript)}
                            size="sm"
                          />
                        </div>
                      </div>
                      <Button variant="primary" size="sm" onClick={handleCreateWorkstream}>
                        Create
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setShowNewWorkstream(false)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setShowNewWorkstream(true)}
                      className="mt-2 flex items-center gap-2 text-sm text-primary-600 hover:text-primary-700 dark:text-primary-400"
                    >
                      <Plus className="h-4 w-4" />
                      Create new workstream
                    </button>
                  )}
                </motion.div>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-700">
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={() => setStep('details')}
                  disabled={!selectedProjectId}
                >
                  Next: Edit Details
                  <ChevronRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </>
          ) : (
            <>
              {/* Step 3: Edit Details */}
              <div className="space-y-4">
                {/* Source Info Banner */}
                {(itemTitle || itemDescription || initialPriority || initialDueDate) && (
                  <div className="rounded-lg bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 p-3">
                    <p className="text-sm text-green-700 dark:text-green-300">
                      ✓ Pre-filled from AI analysis. Edit as needed below.
                    </p>
                  </div>
                )}

                {/* Title */}
                <div>
                  <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    Title
                    {itemTitle && (
                      <span className="text-xs text-green-600 dark:text-green-400 font-normal">(pre-filled)</span>
                    )}
                  </label>
                  <div className="relative mt-1">
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 pr-10 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2">
                      <SpeechToTextButton
                        onTranscript={(transcript) => setTitle(prev => prev ? `${prev} ${transcript}` : transcript)}
                        size="sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                    Notes
                    {itemDescription && (
                      <span className="text-xs text-green-600 dark:text-green-400 font-normal">(pre-filled)</span>
                    )}
                  </label>
                  <div className="relative mt-1">
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={3}
                      placeholder="Add additional notes..."
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 pr-10 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
                    />
                    <div className="absolute right-2 top-2">
                      <SpeechToTextButton
                        onTranscript={(transcript) => setNotes(prev => prev ? `${prev} ${transcript}` : transcript)}
                        size="sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Priority & Status Row */}
                <div className="grid grid-cols-2 gap-4">
                  {/* Priority */}
                  <div>
                    <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                      <Flag className="h-4 w-4" />
                      Priority
                      {initialPriority && (
                        <span className="text-xs text-green-600 dark:text-green-400 font-normal">(pre-filled)</span>
                      )}
                    </label>
                    <div className="mt-2 flex gap-2">
                      {(['high', 'medium', 'low'] as const).map((p) => (
                        <button
                          key={p}
                          onClick={() => setPriority(p)}
                          className={`flex-1 px-3 py-2 rounded-lg border text-sm font-medium capitalize transition-colors ${priority === p
                            ? priorityColors[p]
                            : 'border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400'
                            }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Status */}
                  <div>
                    <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                      <AlertCircle className="h-4 w-4" />
                      Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      className="mt-2 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
                    >
                      {statusOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Due Date */}
                <div>
                  <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    Due Date
                    {initialDueDate && (
                      <span className="text-xs text-green-600 dark:text-green-400 font-normal">(pre-filled)</span>
                    )}
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
                  />
                </div>

                {/* Selected Location Summary */}
                <div className="rounded-lg bg-zinc-50 dark:bg-zinc-800 p-3">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">Saving to:</p>
                  <div className="flex items-center gap-2">
                    <FolderKanban className="h-4 w-4 text-primary-500" />
                    <span className="text-sm font-medium text-zinc-900 dark:text-white">
                      {projects.find((p: { id: string; name: string }) => p.id === selectedProjectId)?.name}
                    </span>
                    {selectedWorkstreamId && (
                      <>
                        <ChevronRight className="h-4 w-4 text-zinc-400" />
                        <Layers className="h-4 w-4 text-zinc-500" />
                        <span className="text-sm text-zinc-700 dark:text-zinc-300">
                          {workstreams.find((w: { id: string; name: string }) => w.id === selectedWorkstreamId)?.name}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex justify-between gap-3 pt-4 mt-4 border-t border-zinc-200 dark:border-zinc-700">
                <Button variant="outline" onClick={() => setStep('select')}>
                  Back
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    onClick={handleSave}
                    disabled={isSaving}
                  >
                    {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save Item
                  </Button>
                </div>
              </div>
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
