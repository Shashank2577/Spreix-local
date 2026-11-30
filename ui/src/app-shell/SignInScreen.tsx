import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { deviceAuth } from '@/auth';
import { setAuthNotice, useAuthNotice } from '@/auth/notice';
import { useAuthStatus } from '@/auth/useAuthStatus';

/** The app's own sign-in screen: the actual sign-in happens in the system browser. */
export function SignInScreen() {
  const status = useAuthStatus();
  const notice = useAuthNotice();
  const [waiting, setWaiting] = useState(false);
  if (status === 'signedIn') return <Navigate to="/v2/home" replace />;

  const start = async () => {
    setAuthNotice(null);
    setWaiting(true);
    try {
      await deviceAuth.beginSignIn();
    } catch (e) {
      setWaiting(false);
      setAuthNotice(`Could not open the sign-in page: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <main className="v2-scope v2-fonts" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div style={{ maxWidth: 360, width: '100%', textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'var(--font-v2-serif)', fontSize: 32, fontWeight: 600 }}>Spreix</h1>
        <p style={{ marginTop: 8, color: 'var(--ink-2)' }}>Sign in to see your meetings and record new ones.</p>
        {notice && (
          <p role="alert" style={{ marginTop: 16, padding: 12, borderRadius: 8, background: 'var(--danger-soft)', color: 'var(--danger)', textAlign: 'left' }}>
            {notice}
          </p>
        )}
        <button
          type="button"
          onClick={start}
          disabled={status === 'loading'}
          style={{ marginTop: 24, width: '100%', padding: '12px 16px', borderRadius: 10, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 600 }}
        >
          {waiting ? 'Continue in your browser…' : 'Sign in'}
        </button>
        {waiting && (
          <button type="button" onClick={() => setWaiting(false)} style={{ marginTop: 12, color: 'var(--ink-2)' }}>
            Didn’t open? Try again
          </button>
        )}
      </div>
    </main>
  );
}
