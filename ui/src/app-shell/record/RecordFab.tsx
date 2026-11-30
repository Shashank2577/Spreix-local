import { Link, useLocation } from 'react-router-dom';
import { useQueueEntries, useRecorderServices, useRecorderState, type RecorderServices } from '@/native/recorder/RecorderProvider';

/** A Record button on every screen of the app. Not rendered in a plain browser, where no recorder exists. */
export function RecordFab() {
  const services = useRecorderServices();
  const { pathname } = useLocation();
  if (!services || pathname === '/record') return null;
  return <Fab services={services} />;
}

function Fab({ services }: { services: RecorderServices }) {
  const state = useRecorderState(services.controller);
  const { entries } = useQueueEntries(services.queue);
  const pending = entries.filter((e) => e.state !== 'done').length;
  const live = state.phase === 'recording' || state.phase === 'interrupted';
  return (
    <Link
      to="/record"
      aria-label={live ? 'Recording in progress, open recorder' : pending > 0 ? `Record, ${pending} recording${pending === 1 ? '' : 's'} waiting to upload` : 'Record'}
      style={{
        position: 'fixed', right: 16, bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))', zIndex: 40,
        height: 52, minWidth: 52, padding: '0 18px', borderRadius: 26, display: 'flex', alignItems: 'center', gap: 8,
        background: live ? 'var(--live)' : 'var(--accent)', color: live ? 'white' : 'var(--on-accent)', fontWeight: 600, boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
      }}
    >
      <span aria-hidden style={{ width: 12, height: 12, borderRadius: 6, background: live ? 'white' : 'var(--on-accent)', opacity: live ? 1 : 0.9 }} />
      {live ? 'Recording' : 'Record'}
      {pending > 0 && !live && <span aria-hidden style={{ background: 'var(--on-accent)', color: 'var(--accent)', borderRadius: 10, padding: '0 6px', fontSize: 12 }}>{pending}</span>}
    </Link>
  );
}
