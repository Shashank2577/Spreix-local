import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { buildDownloadPage, describeFile, humanSize } from './make-download-page.mjs';

const f = (name: string, bytes = 5_000_000) => ({ name, bytes, sha256: 'a'.repeat(64) });
const ALL = [f('Spreix-1.0.0-windows-x64-setup.exe'), f('Spreix-1.0.0-android.apk'), f('Spreix-1.0.0-mac-arm64.dmg'), f('Spreix-1.0.0-mac-x64.dmg'), f('Spreix-1.0.0-mac-arm64.zip')];

describe('download page', () => {
  it('lists every file with a relative download link, its size and its full checksum, in a stable order', () => {
    const html = buildDownloadPage({ version: '1.0.0', files: ALL });
    for (const x of ALL) expect(html).toContain(`href="${x.name}" download`);
    expect(html).toContain('a'.repeat(64));
    expect(html.indexOf('android.apk')).toBeLessThan(html.indexOf('mac-arm64.dmg'));
    expect(html.indexOf('mac-x64.dmg')).toBeLessThan(html.indexOf('windows-x64-setup.exe'));
    expect(html).toContain('4.8 MB');
  });
  it('says plainly that sign-in is not available, unless told it is', () => {
    expect(buildDownloadPage({ version: '1', files: ALL })).toMatch(/signing in is not available yet/);
    expect(buildDownloadPage({ version: '1', files: ALL, signInLive: true })).not.toMatch(/signing in is not available/);
  });
  it('shows install steps only for platforms that are listed', () => {
    const html = buildDownloadPage({ version: '1', files: [f('Spreix-1-android.apk')] });
    expect(html).toContain('Install on Android');
    expect(html).not.toContain('Install on Mac');
    expect(html).not.toContain('Install on Windows');
  });
  it('escapes anything that comes from a file name or a version', () => {
    const html = buildDownloadPage({ version: '<script>x</script>', files: [f('a"><img src=x onerror=alert(1)>-android.apk')] });
    expect(html).not.toContain('<script>x');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
  });
  it('still lists a file it does not recognise instead of dropping it', () => {
    expect(describeFile('mystery.bin').platform).toBe('Other');
    expect(buildDownloadPage({ version: '1', files: [f('mystery.bin')] })).toContain('mystery.bin');
  });
  it('mentions the Android certificate only when one is given', () => {
    expect(buildDownloadPage({ version: '1', files: ALL, androidCertSha256: 'AB:CD' })).toContain('AB:CD');
    expect(buildDownloadPage({ version: '1', files: ALL })).not.toContain('certificate whose SHA-256');
  });
  it('formats sizes', () => {
    expect([500, 2048, 5_000_000, 3_000_000_000].map(humanSize)).toEqual(['1 KB', '2 KB', '4.8 MB', '2.79 GB']);
  });
});
