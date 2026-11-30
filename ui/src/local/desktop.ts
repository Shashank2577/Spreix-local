/**
 * The desktop app's own API (its preload's `window.spreix`), for what the Spreix screens do on this computer beyond
 * the /api routes: dictation, screen capture, the reading voice, cloud sync. Typed loosely on purpose: the desktop
 * app's types live in its own package.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Desktop = {
  dictation: { get(): Promise<any>; set(p: any): Promise<any>; toggle(): Promise<any>; onState(fn: (s: any) => void): () => void }
  screenCapture: { get(): Promise<any>; set(p: any): Promise<any> }
  voice: { get(): Promise<any>; set(p: any): Promise<any>; speak(text: string): Promise<{ wav: Uint8Array } | { error: string }>; onState(fn: (s: any) => void): () => void }
  cloudSync: { get(): Promise<any>; save(f: any): Promise<{ state: any; error: string | null }>; set(on: boolean): Promise<any>; now(): Promise<any>; onState(fn: (s: any) => void): () => void }
}
export const desktop = (): Desktop | null => ((window as unknown as { spreix?: Desktop }).spreix ?? null)
