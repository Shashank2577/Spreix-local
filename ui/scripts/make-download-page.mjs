#!/usr/bin/env node
/**
 * Generates release-artifacts/index.html: a self-contained download page (no external requests) listing every artifact in
 * SHA256SUMS.txt with its size, checksum and install steps. Usage:
 *   node scripts/make-download-page.mjs [--dir release-artifacts] [--sign-in-live] [--version 0.1.0-preview.1]
 * Without --sign-in-live the page says plainly that signing in is not available yet (the servers must enable device sign-in).
 */
import { readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function humanSize(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Maps a file name to what a person calls it. Unknown files are still listed (never silently dropped). */
export function describeFile(name) {
  if (/-android\.apk$/.test(name)) return { platform: 'Android', kind: 'APK', order: 1, steps: 'android' };
  if (/-mac-arm64\.dmg$/.test(name)) return { platform: 'Mac (Apple silicon: M1 and later)', kind: 'DMG', order: 2, steps: 'mac' };
  if (/-mac-x64\.dmg$/.test(name)) return { platform: 'Mac (Intel)', kind: 'DMG', order: 3, steps: 'mac' };
  if (/-windows-x64-setup\.exe$/.test(name)) return { platform: 'Windows 10/11 (64-bit)', kind: 'Installer', order: 4, steps: 'windows' };
  if (/-mac-arm64\.zip$/.test(name)) return { platform: 'Mac (Apple silicon)', kind: 'ZIP (alternative to the DMG)', order: 5, steps: 'mac' };
  if (/-mac-x64\.zip$/.test(name)) return { platform: 'Mac (Intel)', kind: 'ZIP (alternative to the DMG)', order: 6, steps: 'mac' };
  return { platform: 'Other', kind: 'File', order: 99, steps: null };
}

const STEPS = {
  android: ['Download the APK on your phone and open it.', 'Android asks to allow installing from this source once: allow it, then Install.', 'Open Spreix and allow the microphone when asked.'],
  mac: ['Open the DMG and drag Spreix to Applications.', 'Open Spreix. macOS will say it cannot verify the app (it is not notarised yet).', 'Open System Settings, Privacy &amp; Security, scroll to Security and click Open Anyway next to Spreix, then confirm. (The button appears for about an hour after a blocked attempt.)', 'Or, in Terminal: <code>xattr -dr com.apple.quarantine /Applications/Spreix.app</code> and open it normally.', 'Allow the microphone, and Screen &amp; System Audio Recording (to capture the meeting audio), when asked.'],
  windows: ['Run the installer. If your browser says the file is not commonly downloaded, choose Keep, then Keep anyway.', 'Windows shows &ldquo;Windows protected your PC&rdquo; because the installer is not signed yet: click More info, then Run anyway.', 'It installs for your user only (no administrator needed) and starts Spreix.'],
};

/** @param {{version: string, files: Array<{name: string, bytes: number, sha256: string}>, signInLive?: boolean, androidCertSha256?: string}} o */
export function buildDownloadPage({ version, files, signInLive = false, androidCertSha256 }) {
  const rows = files.map((f) => ({ ...f, ...describeFile(f.name) })).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const usedSteps = [...new Set(rows.map((r) => r.steps).filter(Boolean))];
  const table = rows.map((r) => `<tr>
  <td><strong>${esc(r.platform)}</strong><br><span class="muted">${esc(r.kind)}</span></td>
  <td><a href="${encodeURI(r.name)}" download>${esc(r.name)}</a><br><span class="muted">${esc(humanSize(r.bytes))}</span></td>
  <td><code class="sha">${esc(r.sha256)}</code></td>
</tr>`).join('\n');
  const steps = usedSteps.map((k) => `<details><summary>${{ android: 'Install on Android', mac: 'Install on Mac', windows: 'Install on Windows' }[k]}</summary><ol>${STEPS[k].map((s) => `<li>${s}</li>`).join('')}</ol></details>`).join('\n');
  const banner = signInLive
    ? ''
    : `<p class="warn" role="note"><strong>Preview.</strong> These builds install and run, but signing in is not available yet: the Spreix servers have not switched on device sign-in. Check back, or ask your administrator.</p>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spreix downloads</title>
<style>
:root{--bg:#fafafa;--fg:#09090b;--muted:#52525b;--line:#e4e4e7;--card:#fff;--warn:#fef3c7;--warnfg:#78350f}
@media (prefers-color-scheme:dark){:root{--bg:#09090b;--fg:#fafafa;--muted:#a1a1aa;--line:#27272a;--card:#18181b;--warn:#451a03;--warnfg:#fde68a}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
main{max-width:860px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:28px;margin:8px 0}.muted{color:var(--muted);font-size:14px}
.warn{background:var(--warn);color:var(--warnfg);padding:12px 14px;border-radius:10px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}
td{padding:12px;border-top:1px solid var(--line);vertical-align:top}tr:first-child td{border-top:0}
a{color:inherit}.sha{font-size:12px;word-break:break-all}
details{margin:8px 0;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 12px}summary{cursor:pointer;font-weight:600}
@media (max-width:640px){td{display:block;border-top:0}tr{display:block;border-top:1px solid var(--line);padding:6px 0}}
</style></head><body><main>
<h1>Spreix</h1>
<p class="muted">Version ${esc(version)}</p>
${banner}
<h2>Downloads</h2>
<table aria-label="Spreix downloads">${table}</table>
<h2>Install</h2>
${steps}
<h2>Check your download</h2>
<p>Compare the SHA-256 above with your file: <code>shasum -a 256 &lt;file&gt;</code> (Mac), <code>certutil -hashfile &lt;file&gt; SHA256</code> (Windows), <code>sha256sum &lt;file&gt;</code> (Linux).${androidCertSha256 ? `</p><p>The Android app is signed with the certificate whose SHA-256 is <code class="sha">${esc(androidCertSha256)}</code>.` : ''}</p>
<p class="muted">These builds are not signed with a store certificate yet, which is why your computer warns you. Only install files from a link you trust and check the SHA-256.</p>
</main></body></html>
`;
}

export function readChecksums(dir) {
  const text = readFileSync(join(dir, 'SHA256SUMS.txt'), 'utf8');
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(l);
    if (!m) throw new Error(`Bad line in SHA256SUMS.txt: ${l}`);
    const path = join(dir, m[2]);
    if (!existsSync(path)) throw new Error(`SHA256SUMS.txt lists a missing file: ${m[2]}`);
    return { name: m[2], sha256: m[1], bytes: statSync(path).size };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const dir = resolve(arg('--dir', 'release-artifacts'));
  const files = readChecksums(dir);
  const version = arg('--version', (files[0]?.name.match(/-(\d+\.\d+\.\d+[^-]*(?:-[a-z]+\.\d+)?)-/)?.[1]) ?? 'unknown');
  const html = buildDownloadPage({ version, files, signInLive: process.argv.includes('--sign-in-live'), androidCertSha256: arg('--android-cert', undefined) });
  writeFileSync(join(dir, 'index.html'), html);
  console.log(`wrote ${join(dir, 'index.html')} (${files.length} files, version ${version})`);
}
