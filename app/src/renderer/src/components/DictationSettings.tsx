import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { DictationState } from '../../../shared/types'
import { LoadingContent } from './LoadingContent'

/** Electron's accelerator as keys to show: Control+Alt+Space → Ctrl Alt Space, CommandOrControl → ⌘ on a Mac */
export function shortcutKeys(accel: string, mac: boolean): string[] {
  return accel.split('+').map((k) => ({ CommandOrControl: mac ? '⌘' : 'Ctrl', Command: '⌘', Control: mac ? '⌃' : 'Ctrl', Alt: mac ? '⌥' : 'Alt', Option: '⌥', Shift: mac ? '⇧' : 'Shift', Space: t('Space') } as Record<string, string>)[k] ?? k)
}

/** an Electron accelerator from a key press, or null for a press that is only modifiers or has none */
export function acceleratorOf(e: { key: string; code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null
  const mods = [e.metaKey && 'Command', e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean) as string[]
  if (!mods.length) return null
  const key = e.code === 'Space' ? 'Space' : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : /^F\d{1,2}$/.test(e.code) ? e.code : null
  return key ? [...mods, key].join('+') : null
}

const ago = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function DictationSettings() {
  const [s, setS] = useState<DictationState>()
  const [picking, setPicking] = useState(false)
  const mac = window.spreix.platform === 'darwin'
  useEffect(() => { void window.spreix.dictation.get().then(setS); return window.spreix.dictation.onState(setS) }, [])
  const set = async (patch: Parameters<typeof window.spreix.dictation.set>[0]) => setS(await window.spreix.dictation.set(patch))
  const label = t('Dictate anywhere')
  const err = s?.error === 'recording' ? t('Dictation waits while a meeting records.')
    : s?.error === 'no-model' ? t('The speech model is still downloading.')
    : s?.error === 'paste' ? t('Copied to the clipboard. Paste it where you want it.')
    : s?.error === 'mic' ? t("Couldn't use the microphone.")
    : s?.error === 'nothing' ? t("Didn't hear anything.")
    : s?.error === 'failed' ? t("Couldn't write that down. Try again.") : null
  return (
    <>
      <h2 className="settings-section-heading">{t('Dictation')}</h2>
      <LoadingContent pending={!s} testId="dictation-loading"><div data-testid="dictation" className="settings-group">
        <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">{label}</p>
            <p id="dictation-description" className="settings-description">{t('Press the shortcut in any app, speak, and press it again. Spreix Local types what you said, tidied up. It all happens on this computer.')}</p>
          </div>
          <button data-testid="dictation-toggle" role="switch" aria-checked={!!s?.on} aria-label={label} aria-describedby="dictation-description" disabled={!s}
            onClick={() => s && void set({ on: !s.on })} className="settings-toggle"><span className="settings-toggle-knob" /></button>
        </div>
        {s?.on && <>
          <div className="settings-row">
            <div className="settings-row-copy">
              <p className="settings-label">{t('Shortcut')}</p>
              <p className="settings-description">{!s.registered ? <span className="text-danger">{t('Another app uses this shortcut. Pick another.')}</span> : t('Press it once to start and again to stop.')}</p>
            </div>
            <button data-testid="dictation-shortcut" onClick={() => setPicking(true)} onBlur={() => setPicking(false)}
              onKeyDown={(e) => {
                if (!picking) return
                e.preventDefault()
                if (e.key === 'Escape') { setPicking(false); return }
                const a = acceleratorOf(e.nativeEvent)
                if (a) { setPicking(false); void set({ shortcut: a }) }
              }} className="workspace-button settings-action">
              {picking ? t('Press keys…') : shortcutKeys(s.shortcut, mac).map((k) => <kbd key={k}>{k}</kbd>)}
            </button>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy">
              <p className="settings-label">{t('Tidy up with the notes model')}</p>
              <p className="settings-description">{t('Takes out fillers and false starts and fixes punctuation. Off: your words as heard.')}</p>
            </div>
            <button data-testid="dictation-cleanup" role="switch" aria-checked={s.cleanup} aria-label={t('Tidy up with the notes model')} onClick={() => void set({ cleanup: !s.cleanup })} className="settings-toggle"><span className="settings-toggle-knob" /></button>
          </div>
          <div className="settings-row">
            <div className="settings-row-copy" aria-live="polite">
              <div className="flex items-center gap-2">
                <button data-testid="dictation-try" onClick={() => void window.spreix.dictation.toggle().then(setS)} className="workspace-button">
                  {s.phase === 'listening' ? t('Stop and type') : s.phase === 'idle' ? t('Try it') : t('Working…')}
                </button>
                {s.phase === 'listening' && <span data-testid="dictation-listening" className="settings-description">{t('Listening…')}</span>}
              </div>
              {err && <p data-testid="dictation-error" className="settings-description mt-2">{err}</p>}
              {s.history.length > 0 && <ul data-testid="dictation-history" className="mt-3 grid gap-2">
                {s.history.slice(0, 5).map((h) => <li key={h.at} className="rounded-md border border-line bg-bg p-2">
                  <p className="text-[13px] leading-[19px] text-ink">{h.text}</p>
                  <p className="mt-1 text-[11px] text-muted">{[ago(h.at), h.app, h.cleaned ? t('Tidied') : t('As heard'), (h.ms / 1000).toFixed(1) + ' s'].filter(Boolean).join(' · ')}</p>
                </li>)}
              </ul>}
            </div>
          </div>
        </>}
      </div></LoadingContent>
    </>
  )
}
