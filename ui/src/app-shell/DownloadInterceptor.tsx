import { useEffect } from 'react';
import { safeFilename, saveBlobWithShareSheet, usesShareSheet } from '@/native/save-file';
import { getRuntime } from '@/native/runtime';

/** A programmatic `<a download href="blob:...">` click, the way the ported Export menu saves files. */
export function isBlobDownload(anchor: HTMLAnchorElement | null): anchor is HTMLAnchorElement {
  return Boolean(anchor && anchor.hasAttribute('download') && anchor.href.startsWith('blob:'));
}

/**
 * On phones the WebView drops blob downloads without a word while the ported UI says "Downloaded". Catch them here and hand
 * the bytes to the share sheet; a failure is shown, not swallowed. Other platforms are untouched.
 */
export function DownloadInterceptor({ runtime = getRuntime(), save = saveBlobWithShareSheet, onError = (m: string) => window.alert(m) }: {
  runtime?: ReturnType<typeof getRuntime>;
  save?: typeof saveBlobWithShareSheet;
  onError?: (message: string) => void;
}) {
  useEffect(() => {
    if (!usesShareSheet(runtime)) return;
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a') as HTMLAnchorElement | null;
      if (!isBlobDownload(anchor)) return;
      event.preventDefault();
      const name = safeFilename(anchor.getAttribute('download'));
      // fetch() must start now: the ported code revokes the blob URL 100 ms after the click.
      fetch(anchor.href)
        .then((r) => r.blob())
        .then((blob) => save(blob, name))
        .catch((e) => onError(`Could not save ${name}: ${e instanceof Error ? e.message : String(e)}`));
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [runtime, save, onError]);
  return null;
}
