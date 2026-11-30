'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  metadata: Record<string, unknown>;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

interface NotificationsResponse {
  notifications: Notification[];
  unreadCount: number;
}

const QUERY_KEY = ['notifications'];

export function useNotifications() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<NotificationsResponse>({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const res = await spreixFetch('/api/notifications');
      if (!res.ok) throw new Error('Failed to fetch notifications');
      return res.json();
    },
    refetchInterval: 30000,
    staleTime: 15000,
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const res = await spreixFetch(`/api/notifications/${id}`, { method: 'PATCH' });
      if (!res.ok) throw new Error('Failed to mark notification read');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      const res = await spreixFetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'markAllRead' }),
      });
      if (!res.ok) throw new Error('Failed to mark all notifications read');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  return {
    notifications: data?.notifications ?? [],
    unreadCount: data?.unreadCount ?? 0,
    markRead: (id: string) => markRead.mutate(id),
    markAllRead: () => markAllRead.mutate(),
    isLoading,
  };
}
