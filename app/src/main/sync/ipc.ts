import { ipcMain, type BrowserWindow } from 'electron'
import { loadSettings, updateSettings, type Settings } from '../settings'
import type { CloudSyncForm, CloudSyncState } from '../../shared/types'
import { createSync, type SyncConfig } from './engine'
import { S3Error } from './s3'

type Stored = NonNullable<Settings['cloudSync']>

/** what the form may send: plain strings within sensible lengths, a region that looks like one */
export function cleanForm(f: unknown): CloudSyncForm | null {
  if (!f || typeof f !== 'object') return null
  const o = f as Record<string, unknown>
  const str = (k: string, max = 512) => (typeof o[k] === 'string' ? (o[k] as string).trim().slice(0, max) : '')
  const form: CloudSyncForm = {
    endpoint: str('endpoint'), region: str('region', 64) || 'us-east-1', bucket: str('bucket', 63), prefix: str('prefix', 256).replace(/^\/+|\/+$/g, ''),
    accessKeyId: str('accessKeyId', 256), secretAccessKey: typeof o.secretAccessKey === 'string' ? o.secretAccessKey.trim() : undefined,
    includeAudio: o.includeAudio === true, includeSlides: o.includeSlides !== false,
  }
  if (form.endpoint && !/^https?:\/\/[^\s/]+(\/.*)?$/i.test(form.endpoint)) return null
  if (!/^[a-z0-9-]+$/.test(form.region)) return null
  return form
}

/** plain http only to this computer or the local network: keys and meetings never cross the internet unencrypted */
export function endpointAllowed(endpoint: string): boolean {
  if (!endpoint) return true
  const u = new URL(endpoint)
  if (u.protocol === 'https:') return true
  return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.local)$/i.test(u.hostname)
}

/**
 * Settings → Sync to the cloud. The secret key is sealed with the system keychain (safeStorage) and never goes back
 * to the window; a blank secret in the form keeps the stored one.
 */
export function hookCloudSync(d: {
  settingsFile: string; indexFile: string; store: Parameters<typeof createSync>[0]['store']; meetingDir: (id: string) => string
  busy: (id: string) => boolean; appVersion: string; window: () => BrowserWindow | undefined
  seal: (plain: string) => string; open: (sealed: string) => string; everyMs?: number
}) {
  const stored = (): Stored | undefined => loadSettings(d.settingsFile).cloudSync
  const config = (): SyncConfig | null => {
    const s = stored()
    if (!s?.on || !s.bucket || !s.accessKeyId || !s.secret) return null
    let secretAccessKey: string
    try { secretAccessKey = d.open(s.secret) } catch { return null }
    return { endpoint: s.endpoint, region: s.region, bucket: s.bucket, prefix: s.prefix, includeAudio: !!s.includeAudio, includeSlides: s.includeSlides !== false,
      credentials: { accessKeyId: s.accessKeyId, secretAccessKey } }
  }
  const send = () => { const w = d.window(); if (w && !w.isDestroyed()) w.webContents.send('cloud-sync:state', state()) }
  const sync = createSync({ store: d.store, indexFile: d.indexFile, config, meetingDir: d.meetingDir, busy: d.busy, appVersion: d.appVersion, onStatus: send })
  const state = (): CloudSyncState => {
    const s = stored()
    return { on: !!s?.on, endpoint: s?.endpoint ?? '', region: s?.region ?? 'us-east-1', bucket: s?.bucket ?? '', prefix: s?.prefix ?? '',
      accessKeyId: s?.accessKeyId ?? '', hasSecret: !!s?.secret, includeAudio: !!s?.includeAudio, includeSlides: s?.includeSlides !== false, status: sync.status() }
  }
  const failure = (e: unknown) => (e instanceof S3Error ? `${e.code}: ${e.message}` : (e as Error).message)

  ipcMain.handle('cloud-sync:get', state)
  /** saves the form, proves the keys can write there, and turns sync on; nothing is saved as on if the check fails */
  ipcMain.handle('cloud-sync:save', async (_e, raw: unknown): Promise<{ state: CloudSyncState; error: string | null }> => {
    const f = cleanForm(raw)
    if (!f) return { state: state(), error: 'invalid' }
    if (!endpointAllowed(f.endpoint)) return { state: state(), error: 'insecure' }
    const was = stored()
    const secret = f.secretAccessKey ? d.seal(f.secretAccessKey) : was?.secret
    if (!f.bucket || !f.accessKeyId || !secret) return { state: state(), error: 'missing' }
    const next: Stored = { on: true, endpoint: f.endpoint, region: f.region, bucket: f.bucket, prefix: f.prefix, accessKeyId: f.accessKeyId, secret, includeAudio: f.includeAudio, includeSlides: f.includeSlides }
    updateSettings(d.settingsFile, { cloudSync: next })
    try { await sync.check() } catch (e) {
      updateSettings(d.settingsFile, { cloudSync: { ...next, on: false } })
      return { state: state(), error: failure(e) }
    }
    sync.start()
    sync.syncAll()
    void sync.tick()
    return { state: state(), error: null }
  })
  ipcMain.handle('cloud-sync:set', (_e, on: unknown) => {
    const s = stored()
    if (s) updateSettings(d.settingsFile, { cloudSync: { ...s, on: on === true } })
    if (on === true) { sync.start(); sync.syncAll(); void sync.tick() } else sync.start()
    return state()
  })
  ipcMain.handle('cloud-sync:now', async () => { sync.syncAll(); await sync.tick(); return state() })

  sync.start()
  const timer = setInterval(() => { sync.tick().catch((e) => console.error('cloud sync: tick failed', e)) }, d.everyMs ?? 5000)
  timer.unref?.()
  return { stop: () => clearInterval(timer), sync }
}
