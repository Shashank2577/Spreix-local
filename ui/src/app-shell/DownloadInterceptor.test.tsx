import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DownloadInterceptor, isBlobDownload } from '@/app-shell/DownloadInterceptor';

const originalFetch = globalThis.fetch;
let fetchMock: ReturnType<typeof vi.fn>;
const fileBlob = new Blob(['file body']);
beforeEach(() => {
  // jsdom's Blob is not interchangeable with undici's Response, so a plain stand-in for the fetch result.
  fetchMock = vi.fn(async () => ({ ok: true, blob: async () => fileBlob }));
  globalThis.fetch = fetchMock as never;
});
afterEach(() => { globalThis.fetch = originalFetch; document.body.innerHTML = ''; });

const click = (attrs: Record<string, string>) => {
  const a = document.createElement('a');
  for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v);
  document.body.appendChild(a);
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  a.dispatchEvent(event);
  return event;
};

describe('isBlobDownload', () => {
  it('matches only anchors that have a download attribute and a blob: URL', () => {
    const mk = (attrs: Record<string, string>) => { const a = document.createElement('a'); for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v); return a; };
    expect(isBlobDownload(mk({ href: 'blob:https://x/1', download: 'a.txt' }))).toBe(true);
    expect(isBlobDownload(mk({ href: 'blob:https://x/1' }))).toBe(false);
    expect(isBlobDownload(mk({ href: 'https://x/a.txt', download: 'a.txt' }))).toBe(false);
    expect(isBlobDownload(null)).toBe(false);
  });
});

describe('DownloadInterceptor', () => {
  it.each(['ios', 'android'] as const)('on %s: takes the blob, saves it with a safe name, and stops the WebView from ignoring it', async (runtime) => {
    const save = vi.fn(async () => undefined);
    render(<DownloadInterceptor runtime={runtime} save={save} onError={vi.fn()} />);
    const event = click({ href: 'blob:https://localhost/abc', download: '../minutes.docx' });
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith('blob:https://localhost/abc');
    const [blob, name] = save.mock.calls[0] as unknown as [Blob, string];
    expect(name).toBe('minutes.docx');
    expect(blob).toBe(fileBlob);
  });

  it('reports a failed save instead of swallowing it', async () => {
    const onError = vi.fn();
    render(<DownloadInterceptor runtime="android" save={async () => { throw new Error('No space left'); }} onError={onError} />);
    click({ href: 'blob:https://localhost/abc', download: 'a.txt' });
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Could not save a.txt: No space left'));
  });

  it('reports a blob that cannot be read', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const onError = vi.fn();
    render(<DownloadInterceptor runtime="ios" save={vi.fn()} onError={onError} />);
    click({ href: 'blob:https://localhost/gone', download: 'a.txt' });
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Could not save a.txt: Failed to fetch'));
  });

  it.each(['desktop', 'web'] as const)('on %s: does nothing (the platform downloads by itself)', (runtime) => {
    const save = vi.fn();
    render(<DownloadInterceptor runtime={runtime} save={save} onError={vi.fn()} />);
    const event = click({ href: 'blob:https://localhost/abc', download: 'a.txt' });
    expect(event.defaultPrevented).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('leaves ordinary links and non-blob downloads alone on a phone', () => {
    render(<DownloadInterceptor runtime="android" save={vi.fn()} onError={vi.fn()} />);
    expect(click({ href: 'https://example.com/page' }).defaultPrevented).toBe(false);
    expect(click({ href: 'https://example.com/a.pdf', download: 'a.pdf' }).defaultPrevented).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stops listening when unmounted', () => {
    const { unmount } = render(<DownloadInterceptor runtime="android" save={vi.fn()} onError={vi.fn()} />);
    unmount();
    expect(click({ href: 'blob:https://localhost/abc', download: 'a.txt' }).defaultPrevented).toBe(false);
  });
});
