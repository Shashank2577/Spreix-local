'use client';

/**
 * useV2User — lightweight hook for v2 pages.
 *
 * Reads name, email and avatar from our own session (/api/auth/session; the
 * avatar is stored at sign-in by /api/auth/clerk-sync). It used to call
 * Clerk's useUser() for the avatar, which forced ClerkProvider — and the
 * Clerk browser SDK — onto every page of the app. Called once at the v2
 * layout level via UserContextProvider; children use useV2UserContext().
 */

import { useMemo } from 'react';
import { useAuth } from '@/hooks/use-auth';

export interface V2User {
  name: string;
  email: string;
  imageUrl: string;
  isLoaded: boolean;
}

export function useV2User(): V2User {
  const { user: authUser, isLoading: authLoading } = useAuth();

  return useMemo<V2User>(
    () => ({
      name: authUser?.name ?? authUser?.email?.split('@')[0] ?? '',
      email: authUser?.email ?? '',
      imageUrl: authUser?.imageUrl ?? '',
      isLoaded: !authLoading,
    }),
    [authUser, authLoading],
  );
}
