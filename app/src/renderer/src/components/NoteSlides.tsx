import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { Slide } from '../../../shared/types'

const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** The slides captured during this meeting, as a strip under the title: each with when it was shown and what it says */
export function NoteSlides({ id, recording = false }: { id: string; recording?: boolean }) {
  const [slides, setSlides] = useState<Slide[]>([])
  const [open, setOpen] = useState<Slide | null>(null)
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    let live = true
    const load = () => { void window.spreix.screenCapture.slides(id).then((s) => { if (live) setSlides(s) }); void window.spreix.screenCapture.get().then((s) => { if (live) setBlocked(!!s.on && !!s.blocked) }) }
    load()
    const off = window.spreix.screenCapture.onSlides((m) => { if (m === id) load() })
    return () => { live = false; off() }
  }, [id])
  if (!slides.length) return recording && blocked ? (
    <section data-testid="note-slides-blocked" className="mt-3 flex items-center gap-3 rounded-lg border border-line bg-card px-3 py-2 text-[13px]">
      <span className="flex-1">{t('Spreix Local can’t see your screen yet. Allow Screen Recording for it in System Settings, then quit and open it again.')}</span>
      <button className="workspace-button" onClick={() => void window.spreix.screenCapture.openSettings()}>{t('Open System Settings')}</button>
    </section>
  ) : null
  return (
    <section data-testid="note-slides" aria-label={t('Slides')} className="mt-3">
      <p className="mb-2 text-[12px] font-medium text-muted">{t('{count} slides captured', { count: slides.length })}</p>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {slides.map((s) => <button key={s.file} data-testid="note-slide" onClick={() => setOpen(open?.file === s.file ? null : s)}
          className={`shrink-0 rounded-lg border bg-card p-1 text-start ${open?.file === s.file ? 'border-accent' : 'border-line'}`} title={s.text}>
          <img src={s.url} alt={s.text.split('\n')[0] || t('Slide')} className="h-[72px] w-[128px] rounded object-cover" />
          <span className="mt-1 block px-1 text-[11px] text-muted">{clock(s.atMs)}</span>
        </button>)}
      </div>
      {open && <div data-testid="note-slide-detail" className="mt-2 grid gap-3 rounded-xl border border-line bg-card p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <img src={open.url} alt="" className="w-full rounded" />
        <div>
          <p className="text-[12px] font-medium text-muted">{t('Shown at {time} · text read on this computer', { time: clock(open.atMs) })}</p>
          <pre data-testid="note-slide-text" className="mt-2 whitespace-pre-wrap font-sans text-[13px] leading-[20px] text-ink">{open.text || t('Reading the text…')}</pre>
        </div>
      </div>}
    </section>
  )
}
