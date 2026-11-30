/**
 * Small durable key/value storage for NON-secret app state (the upload queue, notes drafts and outbox).
 * Secrets (the refresh token) use src/auth/secret-store.ts instead.
 *
 * Native shells use @capacitor/preferences (UserDefaults / SharedPreferences): unlike a WebView's localStorage it is not
 * evicted by the OS under storage pressure, and an evicted upload queue would silently lose recordings the user has not
 * uploaded yet. A plain browser falls back to localStorage (development only).
 */
import { Preferences } from '@capacitor/preferences';
import { isNativeShell } from '@/native/runtime';

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  keys(prefix: string): Promise<string[]>;
}

export function createMemoryKv(): KeyValueStore {
  const m = new Map<string, string>();
  return {
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => void m.set(k, v),
    remove: async (k) => void m.delete(k),
    keys: async (prefix) => [...m.keys()].filter((k) => k.startsWith(prefix)),
  };
}

const preferencesKv: KeyValueStore = {
  get: async (key) => (await Preferences.get({ key })).value,
  set: async (key, value) => Preferences.set({ key, value }),
  remove: async (key) => Preferences.remove({ key }),
  keys: async (prefix) => (await Preferences.keys()).keys.filter((k) => k.startsWith(prefix)),
};

const localStorageKv: KeyValueStore = {
  get: async (k) => localStorage.getItem(k),
  set: async (k, v) => localStorage.setItem(k, v),
  remove: async (k) => localStorage.removeItem(k),
  keys: async (prefix) => Object.keys(localStorage).filter((k) => k.startsWith(prefix)),
};

export const selectKv = (): KeyValueStore => (isNativeShell() ? preferencesKv : localStorageKv);
