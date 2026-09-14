// LORD IDE UI — Design tokens and theme definitions

export const lordTheme = {
  colors: {
    bg: '#0d0d0d',
    surface: '#141414',
    surface2: '#1a1a1a',
    surface3: '#2a2d2e',
    border: '#2d2d2d',
    borderStrong: '#3d3d3d',
    text: '#d4d4d4',
    textMuted: '#858585',
    textDim: '#555555',
    accent: '#c8a97e',
    accentDim: 'rgba(200, 169, 126, 0.12)',
    green: '#4ec994',
    blue: '#7fb0d4',
    orange: '#f97316',
    purple: '#a78bfa',
    error: '#f44747',
    warning: '#f59e0b',
  },
  fontFamily: {
    sans: "'Inter', system-ui, sans-serif",
    mono: "'JetBrains Mono', 'Menlo', 'Monaco', 'Consolas', monospace",
  },
  fontSize: {
    xs: '10px',
    sm: '11px',
    base: '13px',
    md: '14px',
    lg: '16px',
    xl: '18px',
    '2xl': '24px',
  },
  borderRadius: {
    sm: '3px',
    md: '6px',
    lg: '8px',
    xl: '12px',
    full: '9999px',
  },
  spacing: {
    1: '4px',
    2: '8px',
    3: '12px',
    4: '16px',
    5: '20px',
    6: '24px',
    8: '32px',
    10: '40px',
  },
  shadow: {
    sm: '0 1px 2px rgba(0,0,0,0.3)',
    md: '0 4px 12px rgba(0,0,0,0.4)',
    lg: '0 8px 24px rgba(0,0,0,0.5)',
  },
} as const;

export type LordTheme = typeof lordTheme;

/** CSS custom properties string — inject into :root */
export const lordCSSVars = `
  --lord-bg: ${lordTheme.colors.bg};
  --lord-surface: ${lordTheme.colors.surface};
  --lord-surface-2: ${lordTheme.colors.surface2};
  --lord-surface-3: ${lordTheme.colors.surface3};
  --lord-border: ${lordTheme.colors.border};
  --lord-border-strong: ${lordTheme.colors.borderStrong};
  --lord-text: ${lordTheme.colors.text};
  --lord-text-muted: ${lordTheme.colors.textMuted};
  --lord-text-dim: ${lordTheme.colors.textDim};
  --lord-accent: ${lordTheme.colors.accent};
  --lord-green: ${lordTheme.colors.green};
  --lord-blue: ${lordTheme.colors.blue};
  --lord-orange: ${lordTheme.colors.orange};
  --lord-purple: ${lordTheme.colors.purple};
  --lord-error: ${lordTheme.colors.error};
`.trim();
