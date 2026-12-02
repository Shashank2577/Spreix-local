import { desktopCapturer, ipcMain, nativeImage, Notification, screen, shell, systemPreferences, type BrowserWindow } from 'electron'
import { t } from '../../shared/i18n'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { onMeetingStart, onMeetingStop } from '../meeting'
import { isFake } from '../paths'
import { loadSettings, updateSettings } from '../settings'
import type { Meeting } from '../store'
import type { ScreenCaptureState, Slide } from '../../shared/types'
import { Worker } from 'node:worker_threads'
import { bgraToRgb, ensureMirage, mirageSupported, slideText, type MirageResult } from './mirage'
import { createSlideReader } from './ocr'

/** Mirage in its worker thread (screen/worker.ts): one image at a time */
type Mirage = { describe(rgb: Buffer, width: number, height: number): Promise<MirageResult> }
function startWorker(paths: { lib: string; weights: string }): Promise<Mirage> {
  return new Promise((resolve, reject) => {
    const w = new Worker(join(__dirname, 'mirage-worker.js'), { workerData: paths })
    const waiting = new Map<number, { ok: (r: MirageResult) => void; fail: (e: Error) => void }>()
    let next = 1
    w.on('message', (m: { ready?: boolean; id?: number; result?: MirageResult; error?: string }) => {
      if (m.ready) { resolve({ describe: (rgb, width, height) => new Promise((ok, fail) => { const id = next++; waiting.set(id, { ok, fail }); w.postMessage({ id, rgb, width, height }) }) }); return }
      const p = m.id ? waiting.get(m.id) : undefined
      if (!p) return
      waiting.delete(m.id!)
      if (m.error) p.fail(new Error(m.error)); else p.ok(m.result!)
    })
    w.on('error', (e) => { reject(e); for (const p of waiting.values()) p.fail(e); waiting.clear() })
    w.unref()
  })
}

/**
 * What was on the screen during a meeting: while one records (and this is on), the screen is looked at every few
 * seconds. A view that changed and then held still for a moment (a new slide, a new page of a shared document) is
 * kept as slides/slide-NNNN.png in the meeting's folder, and Mirage reads its text. The notes get that text with when
 * it was shown; the note shows the slides on its timeline. Off by default, as it is the person's screen.
 */

const DEFAULT_EVERY_SEC = 4
/** small grey copy of a frame for comparing: 160 × 90, each pixel the average of its block, so thin text still shows */
const THUMB = { width: 160, height: 90 }
/** a pixel changed when its grey level moved this much (0-255) */
const PIXEL = 24
/** share of pixels changed for a new view (a slide's text is a few percent of the screen), and at most for a view that holds still (a ticking clock) */
const CHANGED = 0.012
const STILL = 0.004
const MAX_SLIDES = 400

export type SlideEntry = { file: string; atMs: number; text: string; scene?: string; about?: string }

/** the grey levels of a BGRA bitmap, box-averaged down to THUMB */
export function greyThumb(bgra: Buffer, width: number, height: number): Uint8Array {
  const out = new Uint8Array(THUMB.width * THUMB.height)
  const step = Math.max(1, Math.floor(Math.min(width / THUMB.width, height / THUMB.height) / 3))
  for (let y = 0; y < THUMB.height; y++) {
    const y0 = Math.floor((y * height) / THUMB.height), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / THUMB.height))
    for (let x = 0; x < THUMB.width; x++) {
      const x0 = Math.floor((x * width) / THUMB.width), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / THUMB.width))
      let sum = 0, n = 0
      for (let sy = y0; sy < y1; sy += step) for (let sx = x0; sx < x1; sx += step) {
        const i = (sy * width + sx) * 4
        sum += (bgra[i] * 29 + bgra[i + 1] * 150 + bgra[i + 2] * 77) >> 8; n++
      }
      out[y * THUMB.width + x] = Math.round(sum / n)
    }
  }
  return out
}
/** the share of pixels (0-1) whose grey level moved by PIXEL or more */
export const difference = (a: Uint8Array, b: Uint8Array): number => { let d = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) >= PIXEL) d++; return d / a.length }

/**
 * Which frames to keep: a frame is kept when it differs from the last kept one (CHANGED) and the frame before it was
 * already the same (STILL), so a slide is taken once it has finished drawing, not halfway through a transition.
 */
export function keeper() {
  let kept: Uint8Array | null = null
  let previous: Uint8Array | null = null
  return (thumb: Uint8Array): boolean => {
    const settled = !!previous && difference(previous, thumb) <= STILL
    previous = thumb
    if (!settled) return false
    if (kept && difference(kept, thumb) < CHANGED) return false
    kept = thumb
    return true
  }
}

export function readIndex(dir: string): SlideEntry[] {
  try { const j = JSON.parse(readFileSync(join(dir, 'slides', 'index.json'), 'utf8')); return Array.isArray(j.slides) ? j.slides : [] } catch { return [] }
}
function writeIndex(dir: string, slides: SlideEntry[]) {
  const file = join(dir, 'slides', 'index.json')
  writeFileSync(`${file}.tmp`, JSON.stringify({ slides }, null, 2)); renameSync(`${file}.tmp`, file)
}

const clock = (ms: number) => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? `${h}:` : ''}${h ? String(m).padStart(2, '0') : m}:${String(x).padStart(2, '0')}` }

/** the slides as the notes prompt has them: "[12:03] text", the same text in a row only once */
export function slidesForNotes(slides: SlideEntry[], maxChars = 6000): string {
  const out: string[] = []
  let last = ''
  for (const s of slides) {
    const text = s.text.trim()
    if (!text || text === last) continue
    last = text
    out.push(`[${clock(s.atMs)}] ${text.replace(/\n+/g, ' / ')}`)
  }
  let joined = out.join('\n')
  if (joined.length > maxChars) joined = joined.slice(0, maxChars).replace(/\n[^\n]*$/, '')
  return joined
}

export function hookScreenCapture(d: { settingsFile: string; modelsDir: string; meetingDir: (id: string) => string; window: () => BrowserWindow | undefined; audioUrl?: (id: string, file: string) => string; forget?: (service: string) => Promise<void> }) {
  const cfg = () => { const s = loadSettings(d.settingsFile).screenCapture ?? {}; return { on: s.on ?? true, everySec: Math.min(30, Math.max(2, s.everySec ?? DEFAULT_EVERY_SEC)) } }
  let mirage: Mirage | null = null
  let loading: Promise<Mirage | null> | null = null
  let ocr = false
  const model = (): Promise<Mirage | null> => {
    if (mirage) return Promise.resolve(mirage)
    if (!mirageSupported()) return Promise.resolve(null)
    loading ??= ensureMirage(join(d.modelsDir, 'mirage')).then(startWorker).then((m) => { mirage = m; ocr = true; console.info('SCREEN', 'Mirage is ready'); return mirage })
      .catch((e) => { console.error('SCREEN: Mirage did not load; slides are kept without their text', e); return null })
      .finally(() => { loading = null })
    return loading
  }
  // the text: Tesseract (English and Hindi); Mirage where Tesseract did not load
  const tesseract = createSlideReader({ dir: d.modelsDir })
  let tesseractFailed = false
  // a Mac only shows the screen to an app allowed under Privacy & Security → Screen Recording; without it every frame is
  // the bare desktop picture, so nothing is kept and the note says what to turn on
  const blocked = () => process.platform === 'darwin' && !isFake() && systemPreferences.getMediaAccessStatus('screen') !== 'granted'
  const state = (): ScreenCaptureState => ({ ...cfg(), available: true, ocr: ocr || !tesseractFailed, ...(blocked() ? { blocked: true } : {}) })
  ipcMain.handle('screen-capture:open-settings', async () => {
    // an earlier version's switch may still be on in System Settings while this one is refused: forget it, so the Mac asks again
    if (blocked() && d.forget) { try { await d.forget('ScreenCapture'); await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => []) } catch { /* System Settings is still useful */ } }
    return shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture')
  })
  let saidBlocked = false
  /** once a run of the app: the log, the note's own notice, and a notification that opens System Settings (asking the Mac for the sources throws while it refuses) */
  const sayBlocked = (id: string) => {
    if (saidBlocked) return
    saidBlocked = true
    console.warn('SCREEN', 'Screen Recording is not allowed for Spreix Local in System Settings: no slides are kept')
    tell(id)
    if (!Notification.isSupported()) return
    const n = new Notification({ title: 'Spreix Local', body: t('Spreix Local can’t see your screen yet. Allow Screen Recording for it in System Settings, then quit and open it again.') })
    n.on('click', () => { void shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture') })
    n.show()
  }
  const tell = (id: string) => { const w = d.window(); if (w && !w.isDestroyed()) w.webContents.send('screen-capture:slides', id) }

  type Run = { id: string; dir: string; startedAt: number; timer: NodeJS.Timeout; keep: (t: Uint8Array) => boolean; busy: boolean; slides: SlideEntry[]; reading: Promise<void> }
  let run: Run | null = null

  async function look(r: Run) {
    if (r.busy || r.slides.length >= MAX_SLIDES) return
    r.busy = true
    try {
      const size = screen.getPrimaryDisplay().size
      const scale = Math.min(1, 1280 / size.width)
      const [src] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(size.width * scale), height: Math.round(size.height * scale) } })
      // (asking for the sources is also what makes the Mac ask for Screen Recording the first time)
      if (blocked()) { sayBlocked(r.id); return }
      if (!src || src.thumbnail.isEmpty() || run !== r) return
      const img = src.thumbnail
      const { width, height } = img.getSize()
      const bgra = img.toBitmap()
      if (!r.keep(greyThumb(bgra, width, height))) return
      const atMs = Date.now() - r.startedAt
      const file = `slide-${String(r.slides.length + 1).padStart(4, '0')}.png`
      mkdirSync(join(r.dir, 'slides'), { recursive: true })
      writeFileSync(join(r.dir, 'slides', file), img.toPNG())
      const entry: SlideEntry = { file, atMs, text: '' }
      r.slides.push(entry)
      writeIndex(r.dir, r.slides)
      tell(r.id)
      // reading the text can take a couple of seconds: one at a time, behind the capture
      const png = img.toPNG()
      r.reading = r.reading.then(async () => {
        if (!tesseractFailed) {
          const t0 = performance.now()
          try {
            entry.text = await tesseract.read(png)
            console.info('SCREEN', `read ${file} in ${((performance.now() - t0) / 1000).toFixed(1)} s: ${entry.text.split('\n').filter(Boolean).length} lines`)
            writeIndex(r.dir, r.slides)
            tell(r.id)
            return
          } catch (e) { tesseractFailed = true; console.error('SCREEN: Tesseract did not load; Mirage reads the slides (English only)', e) }
        }
        const m = await model()
        if (!m) return
        const t0 = performance.now()
        const result: MirageResult = await m.describe(bgraToRgb(bgra, width, height), width, height)
        entry.text = slideText(result)
        entry.scene = Object.values(result.scene ?? {}).join(', ')
        console.info('SCREEN', `read ${file} in ${((performance.now() - t0) / 1000).toFixed(1)} s: ${entry.scene || 'no scene'}, ${entry.text.split('\n').filter(Boolean).length} lines`)
        writeIndex(r.dir, r.slides)
        tell(r.id)
      }).catch((e) => console.error('SCREEN: reading a slide failed', e))
    } catch (e) { if (blocked()) sayBlocked(r.id); else console.error('SCREEN: looking at the screen failed', e) } finally { r.busy = false }
  }

  const start = (m: Meeting) => {
    if (!cfg().on || run) return
    const dir = d.meetingDir(m.id)
    const slides = readIndex(dir)
    const r: Run = { id: m.id, dir, startedAt: m.startedAt, keep: keeper(), busy: false, slides, reading: Promise.resolve(), timer: setInterval(() => void look(r), cfg().everySec * 1000) }
    run = r
    // Tesseract warms up while the first slide is awaited; Mirage only where Tesseract failed
    if (tesseractFailed) void model()
    console.info('SCREEN', `looking at the screen every ${cfg().everySec} s for ${m.id}`)
  }
  const stop = async () => {
    const r = run
    if (!r) return
    run = null
    clearInterval(r.timer)
    await r.reading
    // the reader's worker (about 100 MB) goes with the meeting; the next one starts it again in under a second
    if (!run) tesseract.stop()
  }
  onMeetingStart((m) => start(m))
  onMeetingStop(() => { void stop() })

  ipcMain.handle('screen-capture:get', state)
  ipcMain.handle('screen-capture:set', (_e, patch: unknown) => {
    const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>
    const next = { ...(loadSettings(d.settingsFile).screenCapture ?? {}) }
    if (typeof p.on === 'boolean') next.on = p.on
    if (typeof p.everySec === 'number' && Number.isFinite(p.everySec)) next.everySec = Math.min(30, Math.max(2, Math.round(p.everySec)))
    updateSettings(d.settingsFile, { screenCapture: next })
    return state()
  })
  ipcMain.handle('screen-capture:slides', (_e, id: unknown): Slide[] => {
    if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return []
    const dir = d.meetingDir(id)
    return readIndex(dir).filter((s) => existsSync(join(dir, 'slides', s.file))).map((s) => ({
      file: s.file, atMs: s.atMs, text: s.text, ...(s.about ? { about: s.about } : {}),
      url: nativeImage.createFromPath(join(dir, 'slides', s.file)).resize({ width: 640 }).toDataURL(),
    }))
  })
  return { slidesForNotes: (id: string) => slidesForNotes(readIndex(d.meetingDir(id))), stop }
}
