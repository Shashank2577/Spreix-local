import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { useNavigate } from 'react-router-dom';
import { APP_REDIRECT_URI, deviceAuth } from '@/auth';
import { AuthError } from '@/auth/device-auth';
import { setAuthNotice } from '@/auth/notice';
import { isNativeShell } from '@/native/runtime';

const describe = (e: unknown) => (e instanceof AuthError || e instanceof Error ? e.message : String(e));

/**
 * Receives the sign-in callback:
 *  - native: the OS hands the custom-scheme URL to the app (appUrlOpen);
 *  - browser dev: the sign-in page redirects back here with ?code=&state= in the real query string.
 * Success goes to the app; failure stays on /signin with the reason shown.
 */
export function AuthBootstrap() {
  const navigate = useNavigate();
  useEffect(() => {
    const finish = async (url: string) => {
      try {
        await deviceAuth.completeSignIn(url);
        setAuthNotice(null);
        navigate('/v2/home', { replace: true });
      } catch (e) {
        setAuthNotice(describe(e));
        navigate('/signin', { replace: true });
      }
    };

    if (!isNativeShell()) {
      const q = new URLSearchParams(window.location.search);
      if ((q.get('code') && q.get('state')) || q.get('error')) {
        const href = window.location.href;
        window.history.replaceState(null, '', `${window.location.pathname}#/signin`); // the code must not stay in the address bar
        void finish(href);
      }
      return;
    }
    const handle = CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      if (url.startsWith(APP_REDIRECT_URI)) void finish(url);
    });
    return () => void handle.then((h) => h.remove());
  }, [navigate]);
  return null;
}
