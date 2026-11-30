import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { deviceAuth } from '@/auth';
import { setAuthNotice } from '@/auth/notice';
import { useAuthStatus } from '@/auth/useAuthStatus';

/** Everything under /v2 needs a session; with none, the user is sent to the app's sign-in. */
export function AuthGate() {
  const status = useAuthStatus();
  const navigate = useNavigate();
  useEffect(() => {
    // A session that ends while the app is open (revoked elsewhere) explains itself on /signin.
    return deviceAuth.onChange((e) => {
      if (e.type === 'signedOut' && e.reason !== 'user') {
        setAuthNotice('Your session ended. Please sign in again.');
        navigate('/signin', { replace: true });
      }
    });
  }, [navigate]);
  if (status === 'loading') return null;
  if (status === 'signedOut') return <Navigate to="/signin" replace />;
  return <Outlet />;
}

/**
 * The ported v2 Sign-out button posts /api/auth/logout and then navigates to /login?signed_out=1.
 * In the app, /login ends the DEVICE session (server revocation + local wipe) and lands on /signin.
 */
export function LoginRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    let alive = true;
    deviceAuth.signOut().then(({ remoteRevoked }) => {
      if (!alive) return;
      if (!remoteRevoked) setAuthNotice('Signed out on this device, but the server could not be reached to end the session there.');
      navigate('/signin', { replace: true });
    });
    return () => { alive = false; };
  }, [navigate]);
  return null;
}
