import type { Config } from 'tailwindcss';

/**
 * Semantic design-token utilities (Phase 8.1/8.3).
 * Every color utility resolves through a `--color-*` CSS variable emitted by
 * `themeToCssVars` in @lord/ui, so switching `[data-theme]` re-skins the app
 * with zero layout shift. No raw hex values live in this config.
 */
const tokenColor = (name: string): string => `var(--color-${name})`;

const config: Config = {
  content: [
    './src/**/*.{ts,tsx,js,jsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // structural surfaces
        background: tokenColor('background'),
        'background-alt': tokenColor('background-alt'),
        header: tokenColor('header'),
        panel: tokenColor('panel'),
        sidebar: tokenColor('sidebar'),
        surface: tokenColor('surface'),
        'surface-hover': tokenColor('surface-hover'),
        card: tokenColor('card'),
        'card-selected': tokenColor('card-selected'),
        popover: tokenColor('popover'),
        menu: tokenColor('menu'),
        'menu-hover': tokenColor('menu-hover'),
        input: tokenColor('input'),
        'input-focused': tokenColor('input-focused'),
        // text
        foreground: tokenColor('foreground'),
        'foreground-subtle': tokenColor('foreground-subtle'),
        'foreground-subtlest': tokenColor('foreground-subtlest'),
        'foreground-inverse': tokenColor('foreground-inverse'),
        // borders
        border: tokenColor('border'),
        'border-hover': tokenColor('border-hover'),
        'card-border': tokenColor('card-border'),
        'popover-border': tokenColor('popover-border'),
        'input-border': tokenColor('input-border'),
        'input-border-hover': tokenColor('input-border-hover'),
        'input-border-focused': tokenColor('input-border-focused'),
        // semantic state
        success: tokenColor('success'),
        warning: tokenColor('warning'),
        destructive: tokenColor('destructive'),
        // brand / actions
        brand: tokenColor('brand'),
        'icon-blue': tokenColor('icon-blue'),
        accent: tokenColor('accent'),
        primary: tokenColor('primary'),
        'primary-foreground': tokenColor('primary-foreground'),
        secondary: tokenColor('secondary'),
        // utility surfaces
        tag: tokenColor('tag'),
        toast: tokenColor('toast'),
        tooltip: tokenColor('tooltip'),
        'tooltip-foreground': tokenColor('tooltip-foreground'),
        hover: tokenColor('hover'),
        selected: tokenColor('selected'),
        // workflow timeline
        'workflow-rule': tokenColor('workflow-rule'),
        'workflow-trace': tokenColor('workflow-trace'),
        'workflow-trace-strong': tokenColor('workflow-trace-strong'),
        // legacy aliases (pre-Phase-8 names)
        'lord-bg': tokenColor('background'),
        'lord-surface': tokenColor('surface'),
        'lord-surface-2': tokenColor('header'),
        'lord-border': tokenColor('border'),
        'lord-text': tokenColor('foreground'),
        'lord-muted': tokenColor('foreground-subtle'),
        'lord-accent': tokenColor('brand'),
        'lord-green': tokenColor('success'),
        'lord-blue': tokenColor('icon-blue'),
        'lord-error': tokenColor('destructive'),
      },
      /**
       * The mandatory `text-ui-*` scale (Phase 8.1). Values track
       * `--ui-font-size` (Appearance setting, default 14px) via CSS vars —
       * never Tailwind's built-in text-base/sm/xs for application UI.
       */
      fontSize: {
        'ui-2xs': ['var(--ui-2xs)', { lineHeight: '1.2' }],
        'ui-xs': ['var(--ui-xs)', { lineHeight: '1.3' }],
        'ui-sm': ['var(--ui-sm)', { lineHeight: '1.4' }],
        'ui-caption': ['var(--ui-caption)', { lineHeight: '1.45' }],
        'ui-base': ['var(--ui-base)', { lineHeight: '1.5' }],
        'ui-lg': ['var(--ui-lg)', { lineHeight: '1.4' }],
        'ui-xl': ['var(--ui-xl)', { lineHeight: '1.35' }],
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
