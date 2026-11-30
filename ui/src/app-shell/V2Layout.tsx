import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { UserContextProvider } from '@/components/v2/UserContext';
import { RecordFab } from '@/app-shell/record/RecordFab';
import { RecordingNotes } from '@/app-shell/notes/RecordingNotes';
import { RecordingSpeakers } from '@/app-shell/speakers/RecordingSpeakers';
import '@/styles/v2/tokens.css';
import { isLocal } from '@/lib/local';
import { LocalSetupBanner } from '@/local/LocalSetupBanner';

/** The main repo's app/v2/layout.tsx, minus Next metadata and next/font. */
export function V2Layout() {
  // Bumped after a speaker change: remounting the page makes it re-read names and talk time.
  const [pageKey, setPageKey] = useState(0);
  return (
    <div className="v2-scope v2-fonts" style={{ minHeight: '100vh', fontFamily: 'var(--font-v2-sans)' }}>
      <UserContextProvider>
        {isLocal() && <LocalSetupBanner />}
        <div key={pageKey} style={{ paddingBottom: 'calc(72px + env(safe-area-inset-bottom, 0px))' }}><Outlet /></div>
        <RecordFab />
        {/* One row so the two never overlap; the row itself does not intercept taps. */}
        <div style={{ position: 'fixed', left: 16, bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))', zIndex: 40, display: 'flex', gap: 8, pointerEvents: 'none' }}>
          <RecordingSpeakers onChanged={() => setPageKey((k) => k + 1)} />
          <RecordingNotes />
        </div>
      </UserContextProvider>
    </div>
  );
}
