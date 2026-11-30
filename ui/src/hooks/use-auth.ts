"use client";

import { apiFetch as spreixFetch } from '@/lib/http';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

interface Session {
  userId: string;
  email?: string;
  name?: string | null;
  avatarUrl?: string | null;
  isDemo: boolean;
  isAdmin?: boolean;
  /** An admin is viewing as this user: read-only (spec 006). */
  impersonating?: boolean;
  realEmail?: string | null;
}

/**
 * Where logout lands. Clerk's client SDK is only loaded under /login, so the
 * Clerk session is cleared there (see app/login/login-content.tsx) — not here.
 */
export const SIGNED_OUT_URL = '/login?signed_out=1';

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    spreixFetch('/api/auth/session')
      .then(res => res.json())
      .then(data => {
        setSession(data.session);
        setIsLoading(false);
      })
      .catch(() => {
        setSession(null);
        setIsLoading(false);
      });
  }, []);

  const logout = useCallback(async () => {
    try {
      await spreixFetch('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      console.error('Logout error:', error);
    }
    setSession(null);
    queryClient.clear();
    // The login page signs out of Clerk too, so its SignIn does not
    // immediately re-create the session we just destroyed.
    router.replace(SIGNED_OUT_URL);
  }, [queryClient, router]);

  const user = useMemo(
    () =>
      session
        ? {
            id: session.userId,
            email: session.email,
            name: session.name || session.email?.split('@')[0],
            imageUrl: session.avatarUrl ?? null,
          }
        : null,
    [session]
  );

  return {
    session,
    user,
    userId: session?.userId || null,
    isDemo: session?.isDemo || false,
    /** Platform admin: may open /dashboard/admin and the failed-jobs (DLQ) page. */
    isAdmin: session?.isAdmin || false,
    isLoading,
    isAuthenticated: !!session,
    logout,
  };
}
