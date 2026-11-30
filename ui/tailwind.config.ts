import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#fafafa',
          100: '#f4f4f5',
          200: '#e4e4e7',
          300: '#d4d4d8',
          400: '#a1a1aa',
          500: '#71717a',
          600: '#52525b',
          700: '#3f3f46',
          800: '#27272a',
          900: '#18181b',
          950: '#09090b',
        },
        accent: {
          50: '#fafafa',
          100: '#f4f4f5',
          200: '#e4e4e7',
          300: '#d4d4d8',
          400: '#a1a1aa',
          500: '#71717a',
          600: '#52525b',
          700: '#3f3f46',
          800: '#27272a',
          900: '#18181b',
          950: '#09090b',
        },
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'fade-in': 'fadeIn 0.5s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'slide-down': 'slideDown 0.3s ease-out',
        // v2 — namespaced to keep legacy keyframes untouched
        'v2-pulse': 'v2-pulse 1.6s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'v2-fade-up': 'v2-fade-up var(--dur-slow, 400ms) var(--ease-out, cubic-bezier(0.16,1,0.3,1)) forwards',
        'v2-fade-in': 'v2-fade-in var(--dur-normal, 200ms) var(--ease-out, cubic-bezier(0.16,1,0.3,1)) forwards',
        'v2-scale-in': 'v2-scale-in var(--dur-normal, 200ms) var(--ease-out, cubic-bezier(0.16,1,0.3,1)) forwards',
        'v2-shimmer': 'v2-shimmer 1.5s ease-in-out infinite',
        'v2-live-pulse': 'v2-live-pulse 2s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        slideDown: {
          '0%': { transform: 'translateY(-10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
      // ─────────────────────────────────────────────────────────────────
      // v2 design system (Slice 0 chassis).
      // All keys are namespaced (`v2-*`, `surface-*`, `ink-*`, `line-v2*`,
      // `accent-v2*`, `status-*`) so they cannot collide with the existing
      // `primary`/`accent` color scales used by current pages.
      // Consumers use Tailwind classes like `bg-v2-surface-1`, `text-v2-ink-1`,
      // `border-v2-line`, `text-v2-accent`, etc.
      // ─────────────────────────────────────────────────────────────────
      backgroundColor: {
        'v2-surface-0': 'var(--surface-0)',
        'v2-surface-1': 'var(--surface-1)',
        'v2-surface-2': 'var(--surface-2)',
        'v2-surface-3': 'var(--surface-3)',
        'v2-accent': 'var(--accent)',
        'v2-accent-hover': 'var(--accent-hover)',
        'v2-accent-soft': 'var(--accent-soft)',
        'v2-positive': 'var(--positive)',
        'v2-positive-soft': 'var(--positive-soft)',
        'v2-warn': 'var(--warn)',
        'v2-warn-soft': 'var(--warn-soft)',
        'v2-danger': 'var(--danger)',
        'v2-danger-soft': 'var(--danger-soft)',
        'v2-info': 'var(--info)',
        'v2-info-soft': 'var(--info-soft)',
      },
      textColor: {
        'v2-ink-1': 'var(--ink-1)',
        'v2-ink-2': 'var(--ink-2)',
        'v2-ink-3': 'var(--ink-3)',
        'v2-ink-4': 'var(--ink-4)',
        'v2-accent': 'var(--accent)',
        'v2-accent-hover': 'var(--accent-hover)',
        'v2-positive': 'var(--positive)',
        'v2-warn': 'var(--warn)',
        'v2-danger': 'var(--danger)',
        'v2-info': 'var(--info)',
        'v2-live': 'var(--live)',
      },
      borderColor: {
        'v2-line': 'var(--line)',
        'v2-line-2': 'var(--line-2)',
        'v2-accent': 'var(--accent)',
        'v2-ink-4': 'var(--ink-4)',
      },
      ringColor: {
        'v2-accent': 'var(--accent)',
        'v2-accent-glow': 'var(--accent-glow)',
      },
      borderRadius: {
        'v2-sm': 'var(--r-sm)',
        'v2-md': 'var(--r-md)',
        'v2-lg': 'var(--r-lg)',
        'v2-xl': 'var(--r-xl)',
        'v2-pill': 'var(--r-pill)',
      },
      spacing: {
        'v2-sidebar': 'var(--sidebar-w)',
        'v2-sidebar-collapsed': 'var(--sidebar-collapsed-w)',
        'v2-rail': 'var(--rail-w)',
        'v2-0': 'var(--s-0)',
        'v2-1': 'var(--s-1)',
        'v2-2': 'var(--s-2)',
        'v2-3': 'var(--s-3)',
        'v2-4': 'var(--s-4)',
        'v2-5': 'var(--s-5)',
        'v2-6': 'var(--s-6)',
        'v2-7': 'var(--s-7)',
        'v2-8': 'var(--s-8)',
      },
      boxShadow: {
        'v2-elev-1': 'var(--elev-1)',
        'v2-elev-2': 'var(--elev-2)',
        'v2-elev-3': 'var(--elev-3)',
        'v2-elev-float': 'var(--elev-float)',
      },
      transitionTimingFunction: {
        'v2-out': 'var(--ease-out)',
        'v2-in-out': 'var(--ease-in-out)',
        'v2-spring': 'var(--ease-spring)',
      },
      fontFamily: {
        'v2-serif': ['Plus Jakarta Sans', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        'v2-sans': ['Plus Jakarta Sans', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        'v2-mono': ['JetBrains Mono', 'ui-monospace', 'Menlo', 'monospace'],
        sans: ['Plus Jakarta Sans', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
