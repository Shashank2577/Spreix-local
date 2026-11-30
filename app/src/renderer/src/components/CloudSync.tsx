import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { CloudSyncForm, CloudSyncState } from '../../../shared/types'
import { LoadingContent } from './LoadingContent'
import { Check } from './Icons'

/** why a save was refused, in words */
function errorText(error: string): string {
  if (error === 'invalid') return t('Check the address and the region.')
  if (error === 'insecure') return t('Use an https address. Plain http only works on this computer or your local network.')
  if (error === 'missing') return t('Add the bucket, the access key and the secret key.')
  return t("Couldn't write to that bucket: {reason}", { reason: error })
}

const when = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** Settings → Sync to the cloud: an S3 bucket (or R2, MinIO, B2…) that each finished meeting is uploaded to */
export function CloudSync() {
  const [s, setS] = useState<CloudSyncState>()
  const [form, setForm] = useState<CloudSyncForm>()
  const [secret, setSecret] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    void window.spreix.cloudSync.get().then((x) => { setS(x); setForm(x) })
    return window.spreix.cloudSync.onState(setS)
  }, [])
  const field = (k: keyof CloudSyncForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => f && { ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const save = async () => {
    if (!form) return
    setBusy(true); setError(null)
    try {
      const r = await window.spreix.cloudSync.save({ ...form, ...(secret ? { secretAccessKey: secret } : {}) })
      setS(r.state); setForm(r.state)
      if (r.error) setError(errorText(r.error)); else { setEditing(false); setSecret('') }
    } finally { setBusy(false) }
  }
  const toggle = async () => {
    if (!s) return
    if (!s.on && !s.hasSecret) { setEditing(true); return }
    setBusy(true)
    try { setS(await window.spreix.cloudSync.set(!s.on)) } finally { setBusy(false) }
  }
  const label = t('Sync meetings to the cloud')
  const open = editing || (!!s && !s.on && !s.hasSecret && editing)
  const st = s?.status
  return (
    <>
      <h2 className="settings-section-heading">{t('Sync')}</h2>
      <LoadingContent pending={!s} testId="cloud-sync-loading"><div data-testid="cloud-sync" className="settings-group">
        <div className="settings-row">
          <div className="settings-row-copy">
            <p className="settings-label">{label}</p>
            <p id="cloud-sync-description" className="settings-description">{t('Each meeting, its notes and transcript go to your own storage bucket (Amazon S3, Cloudflare R2, MinIO or any S3-compatible service). Off until you add one.')}</p>
          </div>
          <button data-testid="cloud-sync-toggle" role="switch" aria-checked={!!s?.on} aria-label={label} aria-describedby="cloud-sync-description" disabled={!s || busy}
            onClick={() => void toggle()} className="settings-toggle"><span className="settings-toggle-knob" /></button>
        </div>
        {s?.hasSecret && !open && <div className="settings-row">
          <div className="settings-row-copy" aria-live="polite">
            <p data-testid="cloud-sync-target" dir="ltr" className="settings-label truncate text-start">{`s3://${s.bucket}${s.prefix ? `/${s.prefix}` : ''}`}</p>
            <p data-testid="cloud-sync-status" className={`settings-description ${st?.state === 'failed' ? 'text-danger' : ''}`}>
              {!s.on ? t('Paused')
                : st?.state === 'syncing' ? t('Uploading…')
                : st?.state === 'failed' ? t("Couldn't upload: {reason}", { reason: st.error ?? '' })
                : st?.lastSyncedAt ? <span className="inline-flex items-center gap-1.5"><Check size={14} aria-hidden="true" className="text-muted" />{t('Up to date · last upload {time}', { time: when(st.lastSyncedAt) })}</span>
                : t('Up to date')}
            </p>
            <div className="mt-2 flex gap-2">
              <button data-testid="cloud-sync-now" disabled={busy || !s.on} onClick={() => { setBusy(true); void window.spreix.cloudSync.now().then(setS).finally(() => setBusy(false)) }} className="ghost-btn">{t('Sync now')}</button>
              <button data-testid="cloud-sync-edit" onClick={() => setEditing(true)} className="ghost-btn">{t('Change')}</button>
            </div>
          </div>
        </div>}
        {open && form && <div data-testid="cloud-sync-form" className="settings-row">
          <div className="settings-row-copy grid gap-2">
            {([
              ['endpoint', t('Endpoint'), 'https://<account>.r2.cloudflarestorage.com', t('Leave empty for Amazon S3.')],
              ['region', t('Region'), 'us-east-1', ''],
              ['bucket', t('Bucket'), 'my-meetings', ''],
              ['prefix', t('Project in the bucket'), 'team/alex', t('Optional.')],
              ['accessKeyId', t('Access key'), '', ''],
            ] as const).map(([k, name, placeholder, hint]) => <label key={k} className="grid gap-1">
              <span className="settings-description text-ink">{name}{hint ? <span className="text-muted"> · {hint}</span> : null}</span>
              <input data-testid={`cloud-sync-${k}`} dir="ltr" spellCheck={false} autoComplete="off" value={String(form[k] ?? '')} placeholder={placeholder} onChange={field(k)} className="settings-name-field w-full" />
            </label>)}
            <label className="grid gap-1">
              <span className="settings-description text-ink">{t('Secret key')}{s?.hasSecret ? <span className="text-muted"> · {t('Saved. Leave empty to keep it.')}</span> : null}</span>
              <input data-testid="cloud-sync-secret" dir="ltr" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} className="settings-name-field w-full" />
            </label>
            <label className="settings-description flex items-center gap-2 text-ink"><input data-testid="cloud-sync-audio" type="checkbox" checked={form.includeAudio} onChange={field('includeAudio')} />{t('Also upload recordings')}</label>
            <label className="settings-description flex items-center gap-2 text-ink"><input data-testid="cloud-sync-slides" type="checkbox" checked={form.includeSlides} onChange={field('includeSlides')} />{t('Also upload screen captures')}</label>
            {error && <p data-testid="cloud-sync-error" role="alert" className="settings-description text-danger">{error}</p>}
            <div className="mt-1 flex gap-2">
              <button data-testid="cloud-sync-save" disabled={busy} onClick={() => void save()} className="workspace-button">{busy ? t('Checking…') : t('Save and sync')}</button>
              <button data-testid="cloud-sync-cancel" disabled={busy} onClick={() => { setEditing(false); setError(null); setForm(s) }} className="ghost-btn">{t('Cancel')}</button>
            </div>
          </div>
        </div>}
      </div></LoadingContent>
    </>
  )
}
