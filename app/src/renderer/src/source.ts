import { t } from '../../shared/i18n'

/** Where a meeting was recorded, as the list and the note show it: the call app, Google Meet for a browser call, or by hand */
export type Source = { key: string; label: string }

const BROWSERS = new Set(['Chrome', 'Arc', 'Ardia', 'Dia', 'Safari', 'Edge', 'Firefox', 'Brave', 'Chromium', 'Opera', 'Vivaldi'])
const APPS: Record<string, string> = { Zoom: 'zoom', Teams: 'teams', Webex: 'webex', FaceTime: 'facetime', Slack: 'slack', Discord: 'discord', WhatsApp: 'whatsapp' }

export function sourceOf(m: { app: string | null; title?: string | null }): Source {
  const app = m.app?.trim()
  if (!app) return { key: 'manual', label: t('Recorded by hand') }
  if (APPS[app]) return { key: APPS[app], label: app === 'Teams' ? 'Microsoft Teams' : app }
  if (BROWSERS.has(app)) {
    const title = m.title ?? ''
    if (/\bteams\b/i.test(title)) return { key: 'teams', label: 'Microsoft Teams' }
    if (/\bzoom\b/i.test(title)) return { key: 'zoom', label: 'Zoom' }
    return { key: 'meet', label: 'Google Meet' }
  }
  return { key: 'other', label: app }
}
