import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { assertProductionEnvIsSafe } from './scripts/production-env-guard';

const src = (p: string) => fileURLToPath(new URL(`./src/${p}`, import.meta.url));

// Ported Next code reads process.env.*. Only these keys are defined for the browser;
// server secrets it also mentions (MEETING_BOT_API_KEY, ...) stay undefined on purpose.
const processEnv = (mode: string) => ({
  'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development'),
  'process.env': JSON.stringify({
    NEXT_PUBLIC_V2_PREVIEW_FEATURES: process.env.VITE_V2_PREVIEW_FEATURES ?? 'false',
  }),
});

export default defineConfig(({ mode, command }) => {
  if (command === 'build' && mode === 'production') assertProductionEnvIsSafe(loadEnv(mode, process.cwd(), 'VITE_'));
  return {
  define: processEnv(mode),
  plugins: [react()],
  // Relative asset URLs: the bundle is loaded from capacitor://, https://localhost or a file path, never from a domain root.
  base: './',
  resolve: {
    alias: [
      // REST replacements for the main repo's `'use server'` actions (see src/actions).
      { find: /^@\/app\/actions\/(.*)$/, replacement: src('actions/$1') },
      { find: '@', replacement: src('') },
      // The ported v2 code imports Next's APIs; these shims keep it byte-identical to the main repo.
      { find: /^next\/link$/, replacement: src('shims/next-link.tsx') },
      { find: /^next\/navigation$/, replacement: src('shims/next-navigation.ts') },
      { find: /^next\/dynamic$/, replacement: src('shims/next-dynamic.tsx') },
    ],
  },
  server: {
    port: 5173,
    // Dev only: forward /api to the contract mock (npm run mock) or a real backend via MOCK_TARGET.
    proxy: { '/api': process.env.MOCK_TARGET ?? 'http://localhost:8799' },
  },
  build: { outDir: 'dist', sourcemap: true },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'mock-server/**/*.test.ts', 'scripts/**/*.test.ts', 'plugins/*/electron/**/*.test.ts'],
  },
  };
});
