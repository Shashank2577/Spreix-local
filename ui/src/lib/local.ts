/**
 * Spreix Local: the desktop app that runs these screens on its own engine. Its preload puts `spreixLocal` on the
 * window; then the backend is on this computer (the spreix-api:// scheme), there is no sign-in, and recording uses the
 * desktop app's own recorder. Everywhere else (web, the phone apps) this is null and nothing changes.
 */
export type SpreixLocal = { apiBase: string; platform: string };

export function spreixLocal(): SpreixLocal | null {
  if (typeof window === 'undefined') return null;
  const v = (window as unknown as { spreixLocal?: SpreixLocal }).spreixLocal;
  return v && typeof v.apiBase === 'string' ? v : null;
}

export const isLocal = (): boolean => spreixLocal() !== null;
