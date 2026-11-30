import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app-shell/App';
import { deviceAuth } from '@/auth';
import { devTokenActive } from '@/auth/useAuthStatus';
import { setTokenProvider } from '@/lib/http';
import { isLocal } from '@/lib/local';
import '@/app/globals.css';
import '@/app-shell/fonts.css';

// Dev server only: VITE_DEV_DEVICE_TOKEN skips sign-in with a fixed token, handy against `npm run mock`.
// Never active in a production build (import.meta.env.DEV is false there).
// Spreix Local: no sign-in and no token; the backend is the desktop app itself.
setTokenProvider(isLocal() ? null : devTokenActive() ? { getToken: async () => import.meta.env.VITE_DEV_DEVICE_TOKEN as string } : deviceAuth);

const root = document.getElementById('root');
if (!root) throw new Error('index.html is missing #root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
