import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { VoiceState } from '../../../shared/types'
import { LoadingContent } from './LoadingContent'

let playing: HTMLAudioElement | null = null
let playingUrl: string | null = null

/** Plays text in the chosen voice; a second call stops the first. Resolves when it starts (or fails). */
export async function readAloud(text: string): Promise<{ ok: true; audio: HTMLAudioElement } | { ok: false; error: string }> {
  stopReading()
  const r = await window.spreix.voice.speak(text)
  if ('error' in r) return { ok: false, error: r.error }
  playingUrl = URL.createObjectURL(new Blob([r.wav as BlobPart], { type: 'audio/wav' }))
  playing = new Audio(playingUrl)
  playing.addEventListener('ended', stopReading, { once: true })
  await playing.play().catch(() => {})
  return { ok: true, audio: playing }
}
export function stopReading() {
  playing?.pause(); playing = null
  if (playingUrl) { URL.revokeObjectURL(playingUrl); playingUrl = null }
}

/** A button that reads the given text aloud, and stops it */
export function ReadAloudButton({ text, testId = 'read-aloud', className = 'ghost-btn' }: { text: () => string; testId?: string; className?: string }) {
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'playing'>('idle')
  const [failed, setFailed] = useState(false)
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false; stopReading() }, [])
  const go = useCallback(async () => {
    if (phase !== 'idle') { stopReading(); setPhase('idle'); return }
    setFailed(false); setPhase('preparing')
    const r = await readAloud(text())
    if (!mounted.current) return
    if (!r.ok) { setFailed(true); setPhase('idle'); return }
    setPhase('playing')
    r.audio.addEventListener('ended', () => mounted.current && setPhase('idle'), { once: true })
    r.audio.addEventListener('pause', () => mounted.current && setPhase('idle'), { once: true })
  }, [phase, text])
  return (
    <button data-testid={testId} data-phase={phase} onClick={() => void go()} className={className} title={failed ? t("Couldn't read this aloud.") : undefined}>
      {phase === 'preparing' ? t('Preparing voice…') : phase === 'playing' ? t('Stop reading') : t('Read aloud')}
    </button>
  )
}

/** Settings → Voice: which voice reads notes and answers aloud, how fast, and a sample */
export function VoiceSettings() {
  const [s, setS] = useState<VoiceState>()
  useEffect(() => { void window.spreix.voice.get().then(setS); return window.spreix.voice.onState(setS) }, [])
  return (
    <>
      <h2 className="settings-section-heading">{t('Voice')}</h2>
      <LoadingContent pending={!s} testId="voice-loading"><div data-testid="voice" className="settings-group">
        <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">{t('Reading voice')}</p>
            <p className="settings-description">{s?.downloading
              ? t('Downloading the voice… {percent}%', { percent: Math.round((s.progress ?? 0) * 100) })
              : t('Notes and answers can be read aloud. The voice runs on this computer; it downloads (about 90 MB) the first time.')}</p>
          </div>
          <select data-testid="voice-pick" value={s?.voice} onChange={(e) => void window.spreix.voice.set({ voice: e.target.value }).then(setS)} className="settings-select">
            {s?.voices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">{t('Speed')}</p>
          </div>
          <select data-testid="voice-speed" value={s?.speed ?? 1} onChange={(e) => void window.spreix.voice.set({ speed: Number(e.target.value) }).then(setS)} className="settings-select">
            {[0.8, 0.9, 1, 1.1, 1.25].map((n) => <option key={n} value={n}>{`${n}×`}</option>)}
          </select>
        </div>
        <div className="settings-row">
          <div className="settings-row-copy">
            <ReadAloudButton testId="voice-sample" className="workspace-button" text={() => t('Hi, this is how your notes will sound when they are read aloud.')} />
            {s?.error && <p data-testid="voice-error" className="settings-description text-danger mt-2">{t("Couldn't load the voice. Check your connection and try again.")}</p>}
          </div>
        </div>
      </div></LoadingContent>
    </>
  )
}
