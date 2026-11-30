import { useEffect, useState } from 'react';
import { deviceAuth } from '@/auth';
import { isLocal } from '@/lib/local';

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut';

/** Dev shortcut (vite dev server only): a fixed token seeded from the environment skips sign-in. */
export const devTokenActive = () => isLocal() || (import.meta.env.DEV && Boolean(import.meta.env.VITE_DEV_DEVICE_TOKEN));

export function useAuthStatus(): AuthStatus {
  const [status, setStatus] = useState<AuthStatus>(devTokenActive() ? 'signedIn' : 'loading');
  useEffect(() => {
    if (devTokenActive()) return;
    let alive = true;
    deviceAuth.isSignedIn().then((signedIn) => alive && setStatus(signedIn ? 'signedIn' : 'signedOut'));
    const off = deviceAuth.onChange((e) => setStatus(e.type === 'signedIn' ? 'signedIn' : 'signedOut'));
    return () => { alive = false; off(); };
  }, []);
  return status;
}
