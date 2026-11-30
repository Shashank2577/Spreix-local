import { BrowserWindow, clipboard, globalShortcut, ipcMain, screen } from 'electron'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startCapture, type Capture } from '../capture'
import { transcribeClip } from '../asr'
import { isFake } from '../paths'
import { loadSettings, updateSettings } from '../settings'
import type { Dictation, DictationPhase, DictationState } from '../../shared/types'
import { acceptCleanup, cleanupPrompt, tidy } from './clean'
import { frontApp, insertText } from './insert'

/**
 * Dictation anywhere: press the shortcut, speak, press it again, and what was said is typed into the app in front as
 * clean written text. Everything happens on this computer: the mic through the same recorder as meetings, whisper for
 * the words, the notes model to tidy them. A small pill near the bottom of the screen shows it is listening.
 * Never while a meeting records: the mic is the meeting's then.
 */

export const DEFAULT_SHORTCUT = process.platform === 'darwin' ? 'Alt+Space' : 'Control+Alt+Space'
const MAX_MS = 3 * 60_000
const HISTORY = 20
const CLEANUP_WAIT_MS = 30_000

export function hookDictation(d: {
  settingsFile: string
  historyFile: string
  window: () => BrowserWindow | undefined
  /** a meeting is recording: dictation waits */
  recording: () => boolean
  /** the notes model's answer to one prompt, through the model queue; null when there is no model */
  cleanup: ((prompt: string, signal: AbortSignal) => Promise<string>) | null
  modelReady: () => boolean
  /** names and terms to spell right */
  words: () => string[]
}) {
  const cfg = () => { const s = loadSettings(d.settingsFile).dictation ?? {}; return { on: s.on !== false, shortcut: s.shortcut || DEFAULT_SHORTCUT, cleanup: s.cleanup !== false } }
  let phase: DictationPhase = 'idle'
  let level = 0
  let error: string | null = null
  let registered = ''
  let capture: Capture | null = null
  let dir: string | null = null
  let pcm: Float32Array[] = []
  let started = 0
  let limit: NodeJS.Timeout | undefined
  let stop: AbortController | null = null
  let history: Dictation[] = (() => { try { const j = JSON.parse(readFileSync(d.historyFile, 'utf8')); return Array.isArray(j) ? j.slice(0, HISTORY) : [] } catch { return [] } })()
  let canInsert = true

  const state = (): DictationState => ({ ...cfg(), registered: !!registered, phase, level, history, error, canInsert })
  let pill: BrowserWindow | null = null
  const send = () => {
    const s = state()
    const w = d.window(); if (w && !w.isDestroyed()) w.webContents.send('dictation:state', s)
    if (pill && !pill.isDestroyed() && !pill.webContents.isLoading()) void pill.webContents.executeJavaScript(`update(${JSON.stringify({ phase: s.phase, level: s.level })})`).catch(() => {})
  }
  const set = (p: DictationPhase, e: string | null = error) => { phase = p; error = e; send(); showPill() }

  /** the listening pill: never takes focus, so the app being typed into stays in front */
  function showPill() {
    if (phase === 'idle') { if (pill && !pill.isDestroyed()) pill.hide(); return }
    if (!pill || pill.isDestroyed()) {
      const area = screen.getPrimaryDisplay().workArea
      const w = 260, h = 52
      pill = new BrowserWindow({ width: w, height: h, x: Math.round(area.x + (area.width - w) / 2), y: area.y + area.height - h - 48, frame: false, transparent: true,
        resizable: false, movable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false,
        webPreferences: { sandbox: true, contextIsolation: true, javascript: true } })
      pill.setAlwaysOnTop(true, 'screen-saver')
      pill.setIgnoreMouseEvents(true)
      void pill.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PILL_HTML)}`)
      pill.webContents.once('did-finish-load', () => send())
    }
    if (!pill.isVisible()) pill.showInactive()
  }

  async function begin() {
    if (phase !== 'idle') return
    if (d.recording()) { error = 'recording'; send(); return }
    error = null; pcm = []; level = 0
    dir = mkdtempSync(join(tmpdir(), 'spreix-dictation-'))
    try {
      capture = startCapture(dir, { mic: loadSettings(d.settingsFile).mic ?? null })
    } catch (e) { console.error('dictation: the recorder did not start', e); set('idle', 'mic'); return }
    capture.on('pcm', (track, _ms, samples) => { if (track === 'me') pcm.push(samples.slice()) })
    capture.on('level', (lv) => { level = lv.me; send() })
    capture.on('warn', (code) => { if (code === 'no-mic') { error = 'mic'; void finish(false) } })
    capture.on('ended', ({ crashed }) => { if (crashed && phase === 'listening') { error = 'mic'; void finish(false) } })
    started = Date.now()
    limit = setTimeout(() => void finish(true), MAX_MS)
    set('listening', null)
  }

  async function end(): Promise<Float32Array> {
    clearTimeout(limit)
    const c = capture; capture = null
    await c?.stop().catch((e) => console.error('dictation: stopping the recorder failed', e))
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = null }
    const n = pcm.reduce((a, b) => a + b.length, 0)
    const all = new Float32Array(n)
    let o = 0
    for (const p of pcm) { all.set(p, o); o += p.length }
    pcm = []
    return all
  }

  async function finish(keep: boolean) {
    if (phase !== 'listening') return
    const ms = Date.now() - started
    const app = await frontApp(process.platform, (cmd, args) => new Promise((res, rej) => execFile(cmd, args, { timeout: 2000 }, (e, out) => (e ? rej(e) : res(String(out))))))
    const samples = await end()
    if (!keep || samples.length < 16000 * 0.3) { set('idle'); return }
    stop = new AbortController()
    const signal = stop.signal
    try {
      set('transcribing')
      const words = d.words()
      const raw = await transcribeClip(samples, { prompt: words.length ? `${words.join(', ')}.` : '', signal })
      if (signal.aborted) return
      if (!raw.trim()) { set('idle', 'nothing'); return }
      let text = tidy(raw)
      let cleaned = false
      if (cfg().cleanup && d.cleanup && d.modelReady()) {
        set('cleaning')
        const wait = new Promise<null>((r) => setTimeout(() => r(null), CLEANUP_WAIT_MS))
        const answer = await Promise.race([d.cleanup(cleanupPrompt(raw, words), signal).catch((e) => { console.warn('dictation: cleanup failed', e); return null }), wait])
        const ok = answer ? acceptCleanup(raw, answer) : null
        if (ok) { text = ok; cleaned = true }
      }
      if (signal.aborted) return
      set('inserting')
      const inserted = isFake() && process.env.SPREIX_FAKE_INSERT !== '1' ? (await clipboard.writeText(text), true) : await insertText(text, { clipboard })
      canInsert = inserted
      history = [{ at: Date.now(), raw, text, ms, cleaned, inserted, app }, ...history].slice(0, HISTORY)
      try { writeFileSync(d.historyFile, JSON.stringify(history)) } catch (e) { console.error('dictation: saving the history failed', e) }
      set('idle', inserted ? null : 'paste')
    } catch (e) {
      console.error('dictation failed', e)
      set('idle', (e as Error).message === 'no-speech-model' ? 'no-model' : 'failed')
    } finally { stop = null }
  }

  const toggle = async () => { if (phase === 'idle') await begin(); else if (phase === 'listening') await finish(true) }
  const cancel = async () => { if (phase === 'listening') { await end(); set('idle') } else { stop?.abort(); if (phase !== 'idle') set('idle') } }

  /** the shortcut, registered again when it or the switch changes; false when another app holds it */
  function register() {
    if (registered) { globalShortcut.unregister(registered); registered = '' }
    const c = cfg()
    if (!c.on) return
    try { if (globalShortcut.register(c.shortcut, () => void toggle())) registered = c.shortcut } catch (e) { console.warn('dictation: the shortcut could not be registered', c.shortcut, e) }
    if (!registered) console.warn(`dictation: ${c.shortcut} is taken by another app`)
  }

  ipcMain.handle('dictation:get', state)
  ipcMain.handle('dictation:set', (_e, patch: unknown) => {
    const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>
    const was = loadSettings(d.settingsFile).dictation ?? {}
    const next = { ...was }
    if (typeof p.on === 'boolean') next.on = p.on
    if (typeof p.cleanup === 'boolean') next.cleanup = p.cleanup
    if (typeof p.shortcut === 'string' && /^[\w+]{1,40}$/.test(p.shortcut)) next.shortcut = p.shortcut
    updateSettings(d.settingsFile, { dictation: next })
    register()
    send()
    return state()
  })
  ipcMain.handle('dictation:toggle', async () => { await toggle(); return state() })
  ipcMain.handle('dictation:cancel', async () => { await cancel(); return state() })
  register()
  return { toggle, cancel, state, dispose: () => { if (registered) globalShortcut.unregister(registered); pill?.destroy() } }
}

/** the pill: listening (with the mic's level), then what it's doing; built from the same state the window gets */
const PILL_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>html,body{margin:0;background:transparent;font:500 13px/1 system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
.p{position:absolute;inset:6px;border-radius:999px;background:rgba(20,22,28,.92);color:#fff;display:flex;align-items:center;gap:10px;padding:0 16px;box-shadow:0 6px 24px rgba(0,0,0,.25)}
.d{width:10px;height:10px;border-radius:50%;background:#ef4444;flex:none}.busy .d{background:#7EA6FF;animation:b 1s infinite alternate}@keyframes b{to{opacity:.3}}
.bars{display:flex;gap:3px;align-items:center;height:20px;margin-left:auto}.bars i{width:3px;border-radius:2px;background:#7EA6FF;height:4px;transition:height .08s}</style></head>
<body><div class="p" id="p"><span class="d"></span><span id="t">Listening…</span><span class="bars" id="b"><i></i><i></i><i></i><i></i><i></i></span></div>
<script>const words={listening:'Listening…',transcribing:'Writing it down…',cleaning:'Tidying it up…',inserting:'Typing…'};
function update(s){document.getElementById('t').textContent=words[s.phase]||'';document.getElementById('p').className='p'+(s.phase==='listening'?'':' busy');
const b=document.getElementById('b');b.style.visibility=s.phase==='listening'?'visible':'hidden';[...b.children].forEach((i,k)=>{i.style.height=Math.max(4,Math.min(20,4+s.level*120*(1-Math.abs(k-2)*.25)))+'px'})}</script></body></html>`
