/**
 * Saving a downloaded file on a phone. The ported web UI saves with `blob:` + `<a download>`, which a mobile WebView
 * silently ignores (no DownloadListener for blob URLs), so on iOS/Android the file goes to the app cache and the system
 * share sheet opens ("Save to Files", Drive, email...). Desktop (Electron) and browsers keep their own download behaviour.
 */
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { getRuntime, type Runtime } from '@/native/runtime';

/** Mobile only: the one place the WebView's own download handling does nothing. */
export function usesShareSheet(runtime: Runtime = getRuntime()): boolean {
  return runtime === 'ios' || runtime === 'android';
}

/** A bare file name: no path separators, no control characters, bounded length, never empty. */
export function safeFilename(name: string | null | undefined, fallback = 'export'): string {
  const base = (name ?? '').split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f<>:"|?*]/g, '_').replace(/^\.+/, '').trim();
  const out = cleaned.length > 120 ? cleaned.slice(-120) : cleaned;
  return out || fallback;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.onload = () => {
      const url = String(reader.result);
      const comma = url.indexOf(',');
      if (comma < 0) reject(new Error('Could not encode the file.'));
      else resolve(url.slice(comma + 1));
    };
    reader.readAsDataURL(blob);
  });
}

/** Writes the file to the app cache and opens the share sheet. Rejects (never resolves quietly) if either step fails. */
export async function saveBlobWithShareSheet(blob: Blob, filename: string): Promise<void> {
  const name = safeFilename(filename);
  const data = await toBase64(blob);
  const { uri } = await Filesystem.writeFile({ path: `exports/${Date.now()}-${name}`, data, directory: Directory.Cache, recursive: true });
  await Share.share({ title: name, url: uri, dialogTitle: 'Save or share' });
}
