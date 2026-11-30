/**
 * Where the shared bundle is running. Everything platform-specific branches on
 * this one function, so there is a single place to fix when a platform's
 * detection turns out to be wrong on a real device.
 *
 *  - 'web'      a normal browser (dev server, or the hosted web app)
 *  - 'ios' | 'android'   Capacitor native shell
 *  - 'desktop'  Capacitor Electron platform (Capacitor.getPlatform() === 'electron')
 *
 * Anything Capacitor reports other than 'web' is treated as a native shell, so
 * an unrecognised platform fails safe (strict base-URL and token-storage rules).
 */
import { Capacitor } from '@capacitor/core';

export type Runtime = 'web' | 'ios' | 'android' | 'desktop';

export function getRuntime(): Runtime {
  const platform = Capacitor.getPlatform();
  if (platform === 'web') return 'web';
  if (platform === 'ios' || platform === 'android') return platform;
  return 'desktop';
}

/** True for every shell that loads the bundle from disk instead of from the Spreix web server. */
export function isNativeShell(): boolean {
  return getRuntime() !== 'web';
}
