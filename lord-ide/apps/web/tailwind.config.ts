import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/**/*.{ts,tsx,js,jsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'lord-bg': '#0d0d0d',
        'lord-surface': '#141414',
        'lord-surface-2': '#1a1a1a',
        'lord-border': '#2d2d2d',
        'lord-text': '#d4d4d4',
        'lord-muted': '#858585',
        'lord-accent': '#c8a97e',
        'lord-green': '#4ec994',
        'lord-blue': '#7fb0d4',
        'lord-error': '#f44747',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
