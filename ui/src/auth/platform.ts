import type { Runtime } from '@/native/runtime';

/** The platform names the device-auth contract accepts (docs/handoff/backend/01-device-auth.md): ios | android | mac | windows. */
export type DevicePlatform = 'ios' | 'android' | 'mac' | 'windows';

/** The Electron shell reports one runtime ('desktop'); the server wants the OS, so read it from the user agent. */
export function devicePlatform(runtime: Runtime, userAgent: string): DevicePlatform {
  if (runtime === 'ios' || runtime === 'android') return runtime;
  return /windows/i.test(userAgent) ? 'windows' : 'mac';
}
