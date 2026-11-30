import { apiBaseUrl, apiFetchAnonymous, onUnauthorized } from '@/lib/http';
import { DeviceAuth } from '@/auth/device-auth';
import { devicePlatform } from '@/auth/platform';
import { selectSecretStore } from '@/auth/secret-store';
import { getRuntime, isNativeShell } from '@/native/runtime';
import { openExternal, spreixWebOrigin } from '@/native/web-links';

/** The scheme the app registers; docs/handoff/backend-changes.md §1 allowlists exactly this redirect_uri. */
export const APP_REDIRECT_URI = 'com.spreix.notetaker://auth';

export const deviceAuth = new DeviceAuth({
  store: selectSecretStore(),
  fetchAnonymous: apiFetchAnonymous,
  revokeRemote: async (accessToken) =>
    (await apiFetchAnonymous('/api/auth/device/current', { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } })).ok,
  openExternal,
  // Native: the real web app (or the mock) hosts the sign-in page. Browser dev: the dev server, which proxies /api.
  webOrigin: () => (isNativeShell() ? spreixWebOrigin() : window.location.origin),
  // Native: the app's custom scheme. Browser dev: back to this page (a loopback URL the mock allows).
  redirectUri: () => (isNativeShell() ? APP_REDIRECT_URI : `${window.location.origin}/`),
  platform: devicePlatform(getRuntime(), navigator.userAgent),
  appVersion: (import.meta.env.VITE_APP_VERSION as string | undefined) ?? '0.0.0-dev',
});

// The server rejected a freshly refreshed token too: the session is over.
onUnauthorized(() => void deviceAuth.endSession('server_rejected'));

/** Base URL for diagnostics only. */
export const apiBaseForDisplay = () => apiBaseUrl() || '(same origin)';
