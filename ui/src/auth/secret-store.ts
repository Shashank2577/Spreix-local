/**
 * Where the refresh token lives. It is the long-lived credential, so:
 *   iOS / Android  → Keychain / Keystore-backed storage (@aparajita/capacitor-secure-storage)
 *   desktop        → Electron safeStorage via our SpreixSecureStore plugin (OS keychain encryption)
 *   plain browser  → localStorage, development only (a hosted web build never uses this module's
 *                    sign-in; the web app keeps its cookie session)
 * There is deliberately NO fallback from a native store to localStorage: if secure storage fails,
 * sign-in fails loudly.
 */
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { SpreixSecureStore } from 'spreix-secure-store';
import { getRuntime } from '@/native/runtime';

export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export function createMemoryStore(): SecretStore {
  const m = new Map<string, string>();
  return {
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => void m.set(k, v),
    remove: async (k) => void m.delete(k),
  };
}

const localStorageStore: SecretStore = {
  get: async (k) => localStorage.getItem(k),
  set: async (k, v) => localStorage.setItem(k, v),
  remove: async (k) => localStorage.removeItem(k),
};

const keychainStore: SecretStore = {
  get: async (k) => ((await SecureStorage.get(k)) as string | null) ?? null,
  set: async (k, v) => void (await SecureStorage.set(k, v)),
  remove: async (k) => void (await SecureStorage.remove(k)),
};

const desktopStore: SecretStore = {
  get: async (k) => (await SpreixSecureStore.get({ key: k })).value,
  set: async (k, v) => void (await SpreixSecureStore.set({ key: k, value: v })),
  remove: async (k) => void (await SpreixSecureStore.remove({ key: k })),
};

export function selectSecretStore(): SecretStore {
  switch (getRuntime()) {
    case 'ios':
    case 'android':
      return keychainStore;
    case 'desktop':
      return desktopStore;
    default:
      return localStorageStore;
  }
}
