import { beforeEach, describe, expect, it, vi } from 'vitest';

const writeFile = vi.fn();
const share = vi.fn();
vi.mock('@capacitor/filesystem', () => ({ Filesystem: { writeFile: (a: unknown) => writeFile(a) }, Directory: { Cache: 'CACHE' } }));
vi.mock('@capacitor/share', () => ({ Share: { share: (a: unknown) => share(a) } }));

import { safeFilename, saveBlobWithShareSheet, usesShareSheet } from '@/native/save-file';

beforeEach(() => { writeFile.mockReset(); share.mockReset(); writeFile.mockResolvedValue({ uri: 'file:///cache/exports/1-x.txt' }); share.mockResolvedValue({ activityType: 'x' }); });

describe('usesShareSheet', () => {
  it('is true only on phones', () => {
    expect(['ios', 'android', 'desktop', 'web'].map((r) => usesShareSheet(r as never))).toEqual([true, true, false, false]);
  });
});

describe('safeFilename', () => {
  it.each([
    ['Meeting minutes.docx', 'Meeting minutes.docx'],
    ['../../etc/passwd', 'passwd'],
    ['C:\\Users\\x\\notes.txt', 'notes.txt'],
    ['a/b\\c.md', 'c.md'],
    ['.hidden', 'hidden'],
    ['we<ird>:"|?*.txt', 'we_ird______.txt'],
    ['tab\there\u0000.txt', 'tab_here_.txt'],
    ['   ', 'export'],
    ['', 'export'],
    ['/', 'export'],
  ])('%j -> %j', (input, expected) => expect(safeFilename(input)).toBe(expected));
  it('uses the fallback for null/undefined and bounds the length keeping the extension', () => {
    expect(safeFilename(null, 'x.bin')).toBe('x.bin');
    expect(safeFilename(undefined)).toBe('export');
    const long = 'a'.repeat(300) + '.pdf';
    const out = safeFilename(long);
    expect(out.length).toBe(120);
    expect(out.endsWith('.pdf')).toBe(true);
  });
});

describe('saveBlobWithShareSheet', () => {
  it('writes base64 to the cache under exports/ and opens the share sheet with the written file', async () => {
    await saveBlobWithShareSheet(new Blob(['hello world'], { type: 'text/plain' }), '../notes.txt');
    expect(writeFile).toHaveBeenCalledTimes(1);
    const arg = writeFile.mock.calls[0][0];
    expect(arg).toMatchObject({ directory: 'CACHE', recursive: true, data: btoa('hello world') });
    expect(arg.path).toMatch(/^exports\/\d+-notes\.txt$/);
    expect(share).toHaveBeenCalledWith({ title: 'notes.txt', url: 'file:///cache/exports/1-x.txt', dialogTitle: 'Save or share' });
  });
  it('round-trips binary bytes exactly', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 255]);
    await saveBlobWithShareSheet(new Blob([bytes]), 'pack.zip');
    const decoded = Uint8Array.from(atob(writeFile.mock.calls[0][0].data), (c) => c.charCodeAt(0));
    expect([...decoded]).toEqual([...bytes]);
  });
  it('rejects, and does not open the share sheet, when the file cannot be written', async () => {
    writeFile.mockRejectedValue(new Error('No space left on device'));
    await expect(saveBlobWithShareSheet(new Blob(['x']), 'a.txt')).rejects.toThrow('No space left on device');
    expect(share).not.toHaveBeenCalled();
  });
  it('rejects when sharing fails', async () => {
    share.mockRejectedValue(new Error('Share unavailable'));
    await expect(saveBlobWithShareSheet(new Blob(['x']), 'a.txt')).rejects.toThrow('Share unavailable');
  });
});
