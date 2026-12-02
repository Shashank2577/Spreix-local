import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { ScreenCaptureState } from '../../../shared/types'
import { LoadingContent } from './LoadingContent'

/** Settings → Screen: keep what was shown during meetings, read its text, and give it to the notes */
export function ScreenCaptureSetting() {
  const [s, setS] = useState<ScreenCaptureState>()
  useEffect(() => { void window.spreix.screenCapture.get().then(setS) }, [])
  const label = t('Capture slides during meetings')
  return (
    <>
      <h2 className="settings-section-heading">{t('Screen')}</h2>
      <LoadingContent pending={!s} testId="screen-capture-loading"><div data-testid="screen-capture" className="settings-group">
        <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">{label}</p>
            <p id="screen-capture-description" className="settings-description">{t('While a meeting records, Spreix Local keeps each new slide or shared screen, reads its text on this computer, and uses it in your notes. Ask everyone before you capture what they share.')}</p>
          </div>
          <button data-testid="screen-capture-toggle" role="switch" aria-checked={!!s?.on} aria-label={label} aria-describedby="screen-capture-description" disabled={!s}
            onClick={() => s && void window.spreix.screenCapture.set({ on: !s.on }).then(setS)} className="settings-toggle"><span className="settings-toggle-knob" /></button>
        </div>
        {s?.on && s.blocked && <div data-testid="screen-capture-blocked" className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-description">{t('Spreix Local can’t see your screen yet. Allow Screen Recording for it in System Settings, then quit and open it again.')}</p>
          </div>
          <button className="workspace-button" onClick={() => void window.spreix.screenCapture.openSettings()}>{t('Open System Settings')}</button>
        </div>}
        {s?.on && <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">{t('Look at the screen every')}</p>
            <p className="settings-description">{t('More often catches quick slides; less often uses less of the processor.')}</p>
          </div>
          <select data-testid="screen-capture-every" value={s.everySec} onChange={(e) => void window.spreix.screenCapture.set({ everySec: Number(e.target.value) }).then(setS)} className="settings-select">
            {[2, 4, 8, 15].map((n) => <option key={n} value={n}>{t('{count} seconds', { count: n })}</option>)}
          </select>
        </div>}
      </div></LoadingContent>
    </>
  )
}
