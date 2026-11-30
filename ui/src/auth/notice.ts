import { useSyncExternalStore } from 'react';

/** A sign-in problem the user must see (callback rejected, server refused, ...). Never swallowed. */
let current: string | null = null;
const listeners = new Set<() => void>();
export const setAuthNotice = (message: string | null) => {
  current = message;
  listeners.forEach((l) => l());
};
export const useAuthNotice = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => current);
