'use client';

/**
 * UserContext — provides v2 user data to the entire /v2 subtree.
 *
 * Wrap children with <UserContextProvider> in the v2 layout so every
 * page can call useV2UserContext() instead of fetching auth independently.
 */

import { createContext, useContext, type ReactNode } from 'react';
import { useV2User, type V2User } from '@/hooks/useV2User';

// ── context ───────────────────────────────────────────────────────────────────

const DEFAULT_USER: V2User = {
  name: '',
  email: '',
  imageUrl: '',
  isLoaded: false,
};

const UserContext = createContext<V2User>(DEFAULT_USER);

// ── provider ──────────────────────────────────────────────────────────────────

export function UserContextProvider({ children }: { children: ReactNode }) {
  const user = useV2User();
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}

// ── consumer hook ─────────────────────────────────────────────────────────────

export function useV2UserContext(): V2User {
  return useContext(UserContext);
}
