import { registerPlugin } from '@capacitor/core';
import type { SpreixSecureStorePlugin } from './definitions';

export * from './definitions';
export const SpreixSecureStore = registerPlugin<SpreixSecureStorePlugin>('SpreixSecureStore', {
  web: () => import('./web').then((m) => new m.SpreixSecureStoreWeb()),
});
