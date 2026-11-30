import { registerPlugin } from '@capacitor/core';
import type { SpreixRecorderPlugin } from './definitions';

export * from './definitions';
export const SpreixRecorder = registerPlugin<SpreixRecorderPlugin>('SpreixRecorder', {
  web: () => import('./web').then((m) => new m.SpreixRecorderWeb()),
});
