'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { spreixNavigate } from '@/native/web-links';
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import {
  X,
  Loader2,
  Check,
  ExternalLink,
  AlertCircle,
  Github,
  ChevronDown,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';

const fetcher = (url: string) => spreixFetch(url).then((res) => res.json());

// Provider icons
const LinearIcon = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <svg className={className} style={style} viewBox="0 0 100 100" fill="currentColor">
    <path d="M1.22541 61.5228c-.2225-.9485.90748-1.5459 1.59638-.857L39.3342 97.1782c.6889.6889.0915 1.8189-.857 1.5765-16.56-4.2286-30.5-17.0948-37.2512-37.2319zM96.2 34.2c2.0667-8.6667 2.0667-15 0-19-2.0666-4-.5667-11.66672-6.5-14.33335S77.5333 2.03333 72.2 1c-5.3334-1.03334-11.6667 1.5-19 7.6S38.5333 22.8333 34.2 33c-4.3334 10.1667-7.5 19.5-9.5 28-2 8.5-2.1667 14.8333-.5 19 1.6666 4.1667.8333 11.3333 5.5 14s12.3333-1 20-5.5c7.6666-4.5 15.8333-12.3333 24.5-23.5S94.1333 42.8667 96.2 34.2z" />
  </svg>
);

const NotionIcon = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <svg className={className} style={style} viewBox="0 0 100 100" fill="currentColor">
    <path d="M6.017 4.313l55.333 -4.087c6.797 -0.583 8.543 -0.19 12.817 2.917l17.663 12.443c2.913 2.14 3.883 2.723 3.883 5.053v68.243c0 4.277 -1.553 6.807 -6.99 7.193L24.467 99.967c-4.08 0.193 -6.023 -0.39 -8.16 -3.113L3.3 79.94c-2.333 -3.113 -3.3 -5.443 -3.3 -8.167V11.113c0 -3.497 1.553 -6.413 6.017 -6.8z" />
  </svg>
);

const SlackIcon = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <svg className={className} style={style} viewBox="0 0 24 24" fill="currentColor">
    <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312z" />
  </svg>
);

const MSTeamsIcon = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <svg className={className} style={style} viewBox="0 0 24 24" fill="currentColor">
    <path d="M20.625 8.25h-6.375v6.375h6.375a1.125 1.125 0 0 0 1.125-1.125v-4.125a1.125 1.125 0 0 0-1.125-1.125zM17.25 6.75a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5zM12 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM1.5 10.5v7.5a3 3 0 0 0 3 3h7.5a3 3 0 0 0 3-3v-7.5a3 3 0 0 0-3-3H4.5a3 3 0 0 0-3 3z" />
  </svg>
);

const TodoistIcon = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <svg className={className} style={style} viewBox="0 0 24 24" fill="currentColor">
    <path d="M21 0H3C1.35 0 0 1.35 0 3v18c0 1.65 1.35 3 3 3h18c1.65 0 3-1.35 3-3V3c0-1.65-1.35-3-3-3zM5.7 8.1l1.65-1.05c.15-.15.45-.15.6 0l5.85 3.75c.3.15.3.6 0 .75L8.1 15c-.15.15-.45.15-.6 0l-1.8-1.2c-.15-.15-.15-.6 0-.75l3.45-2.1-3.45-2.1c-.3-.15-.3-.6 0-.75z" />
  </svg>
);

const GoogleDocsIcon = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <svg className={className} style={style} viewBox="0 0 24 24" fill="currentColor">
    <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2zM6 20V4h8v4h4v12H6zm2-9h8v1.5H8V11zm0 3h8v1.5H8V14zm0 3h5v1.5H8V17z" />
  </svg>
);

const providerIcons: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  github: Github,
  linear: LinearIcon,
  notion: NotionIcon,
  slack: SlackIcon,
  ms_teams: MSTeamsIcon,
  todoist: TodoistIcon,
  google_docs: GoogleDocsIcon,
};

const providerColors: Record<string, string> = {
  github: '#24292f',
  linear: '#5E6AD2',
  notion: '#000000',
  slack: '#4A154B',
  ms_teams: '#6264A7',
  todoist: '#E44332',
  google_docs: '#4285F4',
};

interface PushToProviderModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: {
    type: 'task' | 'insight' | 'highlight';
    id: string;
    title: string;
    description?: string;
    recordingId: string;
  };
  onSuccess?: (result: { provider: string; url: string }) => void;
}

interface Connection {
  id: string;
  provider: string;
  providerAccountName: string;
  settings: Record<string, unknown>;
}

interface Project {
  id: string;
  name: string;
}

export function PushToProviderModal({
  isOpen,
  onClose,
  item,
  onSuccess,
}: PushToProviderModalProps) {
  // Real session user. This used to be DEMO_USER_ID, which meant every
  // logged-in customer saw the demo account's agent suggestions and project
  // context, and the React Query cache key was identical for all of them.
  const { userId } = useAuth();

  const [selectedConnection, setSelectedConnection] = useState<Connection | null>(null);
  const [selectedProject, setSelectedProject] = useState<string>('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [result, setResult] = useState<{ success: boolean; url?: string; error?: string } | null>(null);

  // Fetch connections
  const { data: connectionsData, isLoading: loadingConnections } = useQuery({
    queryKey: ['connections', userId],
    queryFn: () => fetcher(`/api/connections?userId=${userId}`),
    enabled: isOpen,
  });

  const connections: Connection[] = connectionsData?.connections || [];
  const connectedProviders = connections.filter(c =>
    ['github', 'linear', 'notion', 'slack', 'todoist', 'ms_teams', 'google_docs'].includes(c.provider)
  );

  // Fetch projects when connection is selected
  useEffect(() => {
    if (!selectedConnection) {
      setProjects([]);
      return;
    }

    const fetchProjects = async () => {
      setLoadingProjects(true);
      try {
        // Try to fetch real projects from the API
        const response = await spreixFetch(`/api/connections/${selectedConnection.id}/projects`);

        if (response.ok) {
          const data = await response.json();
          setProjects(data.projects || []);
        } else {
          // Fallback to mock projects for demo
          const mockProjects: Record<string, Project[]> = {
            github: [
              { id: 'owner/repo1', name: 'my-project' },
              { id: 'owner/repo2', name: 'another-repo' },
            ],
            linear: [
              { id: 'proj-1', name: 'Product' },
              { id: 'proj-2', name: 'Engineering' },
            ],
            notion: [
              { id: 'db-1', name: 'Tasks Database' },
              { id: 'db-2', name: 'Meeting Notes' },
            ],
            slack: [
              { id: 'channel-1', name: '#general' },
              { id: 'channel-2', name: '#team-updates' },
            ],
            todoist: [
              { id: 'proj-1', name: 'Inbox' },
              { id: 'proj-2', name: 'Work' },
            ],
          };
          setProjects(mockProjects[selectedConnection.provider] || []);
        }

        // Set default from settings if available
        const defaultProject = selectedConnection.settings?.defaultProjectId as string | undefined;
        if (defaultProject) {
          setSelectedProject(defaultProject);
        }
      } catch (error) {
        console.error('Error fetching projects:', error);
        setProjects([]);
      } finally {
        setLoadingProjects(false);
      }
    };

    fetchProjects();
  }, [selectedConnection]);

  const handlePush = async () => {
    if (!selectedConnection) return;

    setPushing(true);
    setResult(null);

    try {
      const response = await spreixFetch('/api/sync/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemType: item.type,
          sourceId: item.id,
          recordingId: item.recordingId,
          provider: selectedConnection.provider,
          connectionId: selectedConnection.id,
          targetConfig: {
            projectId: selectedProject || undefined,
          },
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setResult({ success: true, url: data.externalUrl });
        onSuccess?.({ provider: selectedConnection.provider, url: data.externalUrl });
      } else {
        setResult({ success: false, error: data.error || 'Failed to push' });
      }
    } catch (error) {
      setResult({ success: false, error: 'Network error' });
    } finally {
      setPushing(false);
    }
  };

  const handleClose = () => {
    setResult(null);
    setSelectedConnection(null);
    setSelectedProject('');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
        onClick={handleClose}
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl dark:bg-zinc-900"
        >
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
              Push to External Service
            </h2>
            <Button variant="ghost" size="icon" onClick={handleClose}>
              <X className="h-5 w-5" />
            </Button>
          </div>

          {/* Item Preview */}
          <div className="mb-4 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800">
            <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase mb-1">
              {item.type}
            </p>
            <p className="text-sm font-medium text-zinc-900 dark:text-white line-clamp-2">
              {item.title}
            </p>
          </div>

          {/* Loading Connections */}
          {loadingConnections && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
            </div>
          )}

          {/* No Connections */}
          {!loadingConnections && connectedProviders.length === 0 && (
            <div className="text-center py-8">
              <AlertCircle className="h-8 w-8 mx-auto text-zinc-300 dark:text-zinc-600 mb-2" />
              <p className="text-zinc-500 dark:text-zinc-400">
                No integrations connected
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  handleClose();
                  spreixNavigate('/dashboard/settings/integrations');
                }}
              >
                Connect Integrations
              </Button>
            </div>
          )}

          {/* Success State */}
          {result?.success && (
            <div className="text-center py-6">
              <div className="mx-auto w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-4">
                <Check className="h-6 w-6 text-green-600 dark:text-green-400" />
              </div>
              <p className="text-zinc-900 dark:text-white font-medium mb-2">
                Pushed successfully!
              </p>
              {result.url && (
                <a
                  href={result.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700"
                >
                  View in {selectedConnection?.provider}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <div className="mt-4">
                <Button variant="outline" onClick={handleClose}>
                  Done
                </Button>
              </div>
            </div>
          )}

          {/* Error State */}
          {result && !result.success && (
            <div className="text-center py-6">
              <div className="mx-auto w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mb-4">
                <X className="h-6 w-6 text-red-600 dark:text-red-400" />
              </div>
              <p className="text-zinc-900 dark:text-white font-medium mb-2">
                Failed to push
              </p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {result.error}
              </p>
              <div className="mt-4 flex gap-2 justify-center">
                <Button variant="outline" onClick={() => setResult(null)}>
                  Try Again
                </Button>
                <Button variant="ghost" onClick={handleClose}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {/* Connection Selection */}
          {!loadingConnections && connectedProviders.length > 0 && !result && (
            <div className="space-y-4">
              {/* Provider List */}
              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                  Select destination
                </label>
                <div className="space-y-2">
                  {connectedProviders.map((connection) => {
                    const Icon = providerIcons[connection.provider] || Github;
                    const color = providerColors[connection.provider] || '#000';
                    const isSelected = selectedConnection?.id === connection.id;

                    return (
                      <button
                        key={connection.id}
                        onClick={() => setSelectedConnection(connection)}
                        className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors ${isSelected
                          ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                          : 'border-zinc-200 dark:border-zinc-700 hover:border-primary-300'
                          }`}
                      >
                        <div
                          className="w-10 h-10 rounded-lg flex items-center justify-center"
                          style={{ backgroundColor: `${color}15` }}
                        >
                          <Icon className="h-5 w-5" style={{ color }} />
                        </div>
                        <div className="flex-1 text-left">
                          <p className="font-medium text-zinc-900 dark:text-white capitalize">
                            {connection.provider}
                          </p>
                          {connection.providerAccountName && (
                            <p className="text-xs text-zinc-500">
                              {connection.providerAccountName}
                            </p>
                          )}
                        </div>
                        {isSelected && (
                          <Check className="h-5 w-5 text-primary-500" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Project Selection */}
              {selectedConnection && (
                <div>
                  <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">
                    Target project/repository
                  </label>
                  {loadingProjects ? (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
                    </div>
                  ) : (
                    <div className="relative">
                      <select
                        value={selectedProject}
                        onChange={(e) => setSelectedProject(e.target.value)}
                        className="w-full appearance-none rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 pr-10 text-sm outline-none focus:border-primary-500"
                      >
                        <option value="">Select...</option>
                        {projects.map((project) => (
                          <option key={project.id} value={project.id}>
                            {project.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex gap-2 pt-2">
                <Button variant="ghost" className="flex-1" onClick={handleClose}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={handlePush}
                  disabled={!selectedConnection || pushing}
                >
                  {pushing ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Pushing...
                    </>
                  ) : (
                    'Push'
                  )}
                </Button>
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

export default PushToProviderModal;
