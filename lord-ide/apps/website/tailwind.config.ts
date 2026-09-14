import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      colors: {
        'lord-bg': '#0a0a0a',
        'lord-surface': '#111111',
        'lord-border': '#1f1f1f',
        'lord-text': '#d4d4d4',
        'lord-muted': '#6b6b6b',
        'lord-accent': '#c8a97e',
      },
    },
  },
  plugins: [],
};

export default config;
