'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Loader2,
  Flag,
  Calendar,
  User,
  FileText,
  Clock,
  Video,
  CheckCircle2,
  Circle,
  ArrowRightCircle,
  Github,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatDuration } from '@/lib/utils';

export interface TaskData {
  id: string;
  title: string;
  description?: string;
  ownerName?: string;
  priority: 'high' | 'medium' | 'low';
  status: 'pending' | 'in_progress' | 'completed';
  dueDate?: string;
  timestamp?: number;
  meetingTitle?: string;
  recordingId?: string;
  externalId?: string;
  externalUrl?: string;
  externalProvider?: string;
}

interface TaskDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: TaskData | null;
  onUpdate?: (taskId: string, updates: Partial<TaskData>) => Promise<void>;
  onDelete?: (taskId: string) => Promise<void>;
  onPushToExternal?: (taskId: string, provider: string) => Promise<void>;
}

const priorityColors = {
  high: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800',
  medium: 'bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-950/30 dark:text-yellow-400 dark:border-yellow-800',
  low: 'bg-green-100 text-green-700 border-green-200 dark:bg-green-950/30 dark:text-green-400 dark:border-green-800',
};

const statusOptions = [
  { value: 'pending', label: 'To Do', icon: Circle, color: 'text-zinc-500' },
  { value: 'in_progress', label: 'In Progress', icon: ArrowRightCircle, color: 'text-blue-500' },
  { value: 'completed', label: 'Done', icon: CheckCircle2, color: 'text-green-500' },
];

export function TaskDetailModal({
  isOpen,
  onClose,
  task,
  onUpdate,
  onDelete,
  onPushToExternal,
}: TaskDetailModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPushing, setIsPushing] = useState(false);

  // Editable fields
  const [title, setTitle] = useState(task?.title || '');
  const [description, setDescription] = useState(task?.description || '');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>(task?.priority || 'medium');
  const [status, setStatus] = useState<'pending' | 'in_progress' | 'completed'>(task?.status || 'pending');
  const [dueDate, setDueDate] = useState(task?.dueDate || '');
  const [ownerName, setOwnerName] = useState(task?.ownerName || '');

  // Reset fields when task changes
  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description || '');
      setPriority(task.priority);
      setStatus(task.status);
      setDueDate(task.dueDate || '');
      setOwnerName(task.ownerName || '');
      setIsEditing(false);
    }
  }, [task]);

  const handleSave = async () => {
    if (!task || !onUpdate) return;

    setIsSaving(true);
    try {
      await onUpdate(task.id, {
        title,
        description,
        priority,
        status,
        dueDate: dueDate || undefined,
        ownerName: ownerName || undefined,
      });
      setIsEditing(false);
    } catch (err) {
      console.error('Failed to update task:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!task || !onDelete) return;
    if (!confirm('Are you sure you want to delete this task?')) return;

    setIsDeleting(true);
    try {
      await onDelete(task.id);
      onClose();
    } catch (err) {
      console.error('Failed to delete task:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  const handlePushToExternal = async (provider: string) => {
    if (!task || !onPushToExternal) return;

    setIsPushing(true);
    try {
      await onPushToExternal(task.id, provider);
    } catch (err) {
      console.error('Failed to push to external:', err);
    } finally {
      setIsPushing(false);
    }
  };

  // Quick status change
  const handleStatusChange = async (newStatus: 'pending' | 'in_progress' | 'completed') => {
    if (!task || !onUpdate) return;

    setStatus(newStatus);
    try {
      await onUpdate(task.id, { status: newStatus });
    } catch (err) {
      console.error('Failed to update status:', err);
      setStatus(task.status); // revert
    }
  };

  if (!isOpen || !task) return null;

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
          className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl dark:bg-zinc-900 max-h-[90vh] overflow-y-auto"
        >
          {/* Header */}
          <div className="flex items-start justify-between mb-4">
            <div className="flex-1">
              {isEditing ? (
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="text-xl font-semibold text-zinc-900 dark:text-white w-full bg-transparent border-b border-primary-500 focus:outline-none pb-1"
                  autoFocus
                />
              ) : (
                <h2 className="text-xl font-semibold text-zinc-900 dark:text-white">
                  {task.title}
                </h2>
              )}

              {/* Meeting Source */}
              {task.meetingTitle && (
                <div className="flex items-center gap-2 mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                  <Video className="h-4 w-4" />
                  <span>From: {task.meetingTitle}</span>
                  {task.timestamp !== undefined && task.timestamp > 0 && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDuration(task.timestamp)}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!isEditing && onUpdate && (
                <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                  Edit
                </Button>
              )}
              <Button variant="ghost" size="icon" onClick={onClose}>
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>

          {/* Quick Status Change */}
          <div className="mb-6">
            <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2 block">
              Status
            </label>
            <div className="flex gap-2">
              {statusOptions.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.value}
                    onClick={() => handleStatusChange(opt.value as 'pending' | 'in_progress' | 'completed')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-all ${status === opt.value
                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/30'
                        : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'
                      }`}
                  >
                    <Icon className={`h-4 w-4 ${opt.color}`} />
                    <span className="text-sm font-medium text-zinc-900 dark:text-white">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Description */}
          <div className="mb-6">
            <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2 mb-2">
              <FileText className="h-4 w-4" />
              Description
            </label>
            {isEditing ? (
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                placeholder="Add a description..."
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
              />
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap">
                {task.description || 'No description'}
              </p>
            )}
          </div>

          {/* Meta Grid */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            {/* Priority */}
            <div>
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2 mb-2">
                <Flag className="h-4 w-4" />
                Priority
              </label>
              {isEditing ? (
                <div className="flex gap-2">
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
              ) : (
                <Badge className={priorityColors[task.priority]}>
                  {task.priority}
                </Badge>
              )}
            </div>

            {/* Due Date */}
            <div>
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2 mb-2">
                <Calendar className="h-4 w-4" />
                Due Date
              </label>
              {isEditing ? (
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
                />
              ) : (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'No due date'}
                </p>
              )}
            </div>

            {/* Owner */}
            <div>
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2 mb-2">
                <User className="h-4 w-4" />
                Assigned To
              </label>
              {isEditing ? (
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Enter name..."
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
                />
              ) : (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {task.ownerName || 'Unassigned'}
                </p>
              )}
            </div>
          </div>

          {/* External Link */}
          {task.externalUrl && (
            <div className="mb-6 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {task.externalProvider === 'github' && <Github className="h-4 w-4" />}
                  <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Synced to {task.externalProvider}
                  </span>
                </div>
                <a
                  href={task.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700"
                >
                  Open
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}

          {/* Push to External */}
          {!task.externalUrl && onPushToExternal && (
            <div className="mb-6">
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2 block">
                Push to External Service
              </label>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePushToExternal('generic')}
                  disabled={isPushing}
                >
                  {isPushing ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <ExternalLink className="mr-2 h-4 w-4" />
                  )}
                  Push to Apps
                </Button>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-between pt-4 border-t border-zinc-200 dark:border-zinc-700">
            {onDelete && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDelete}
                disabled={isDeleting}
                className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                {isDeleting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="mr-2 h-4 w-4" />
                )}
                Delete
              </Button>
            )}
            <div className="flex gap-2 ml-auto">
              {isEditing ? (
                <>
                  <Button variant="outline" onClick={() => setIsEditing(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" onClick={handleSave} disabled={isSaving}>
                    {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save Changes
                  </Button>
                </>
              ) : (
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
