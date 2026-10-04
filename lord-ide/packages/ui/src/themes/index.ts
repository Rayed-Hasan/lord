// LORD IDE — Theme Engine (Phase 8.2)
// Light + Dark + custom themes built on the semantic color tokens, with
// WCAG-validated contrast. Switching themes swaps CSS variables only — no
// layout shift, no component changes. ZCode Zai Light/Dark + Zed theme
// selector inspired.

import {
  COLOR_TOKENS,
  DEFAULT_UI_FONT_SIZE,
  type ColorToken,
  fontScaleCssVars,
} from '../tokens/index.js';
import { checkContrast, AA_NON_TEXT, AA_TEXT, type ContrastCheck } from './contrast.js';

export * from './contrast.js';

/** Every theme defines every semantic token — that is what makes switching instant. */
export type ThemeTokens = Record<ColorToken, string>;

export type ThemeMode = 'system' | 'light' | 'dark';

export interface LordThemeDefinition {
  /** Stable theme id. */
  name: string;
  mode: 'light' | 'dark' | 'custom';
  tokens: ThemeTokens;
}

// ─── Dark theme (Zai Dark inspired, LORD gold brand) ────────────────────────

export const darkTheme: LordThemeDefinition = {
  name: 'LORD Dark',
  mode: 'dark',
  tokens: {
    brand: '#c8a97e',
    'icon-blue': '#7fb0d4',
    accent: '#26221a',
    background: '#0d0d0d',
    'background-alt': '#181818',
    header: '#1a1a1a',
    panel: '#1e1e1e',
    sidebar: '#141414',
    surface: '#141414',
    'surface-hover': '#2a2d2e',
    card: '#1a1a1a',
    'card-selected': '#2a2d2e',
    popover: '#1e1e1e',
    menu: '#1e1e1e',
    'menu-hover': '#2a2d2e',
    input: '#1e1e1e',
    'input-focused': '#1e1e1e',
    foreground: '#d4d4d4',
    'foreground-subtle': '#858585',
    'foreground-subtlest': '#6b6b6b',
    'foreground-inverse': '#0d0d0d',
    border: '#2d2d2d',
    'border-hover': '#3d3d3d',
    'card-border': '#2d2d2d',
    'popover-border': '#3d3d3d',
    'input-border': '#3d3d3d',
    'input-border-hover': '#555555',
    'input-border-focused': '#c8a97e',
    success: '#4ec994',
    'success-foreground': '#0d0d0d',
    warning: '#f59e0b',
    'warning-foreground': '#0d0d0d',
    destructive: '#f44747',
    'destructive-foreground': '#0d0d0d',
    'idle-task': '#7fb0d4',
    'idle-task-surface': '#16222e',
    'diff-added': '#0f2a1c',
    'diff-added-foreground': '#7ee2a8',
    'diff-removed': '#2c1416',
    'diff-removed-foreground': '#ff9d9d',
    'interaction-ask-surface': '#17232e',
    'interaction-ask-foreground': '#7fb0d4',
    'interaction-ask-fill': '#7fb0d4',
    'interaction-confirmation-surface': '#12301f',
    'interaction-confirmation-foreground': '#4ec994',
    'workflow-rule': '#1f1f1f',
    'workflow-trace': '#343434',
    'workflow-trace-strong': '#9a9a9a',
    toast: '#1f1f1f',
    tooltip: '#2a2d2e',
    'tooltip-foreground': '#d4d4d4',
    'tooltip-tag': '#3d4450',
    'tooltip-tag-foreground': '#d4d4d4',
    tag: '#2a2d2e',
    'find-highlight': '#4f4317',
    'find-highlight-active': '#6b581c',
    hover: '#2a2d2e',
    selected: '#2a2d2e',
    primary: '#c8a97e',
    'primary-foreground': '#0d0d0d',
    secondary: '#2a2d2e',
  },
};

// ─── Light theme (Zai Light inspired) ────────────────────────────────────────

export const lightTheme: LordThemeDefinition = {
  name: 'LORD Light',
  mode: 'light',
  tokens: {
    brand: '#7a5c2e',
    'icon-blue': '#0969da',
    accent: '#f4ecd8',
    background: '#ffffff',
    'background-alt': '#f6f7f9',
    header: '#f3f4f6',
    panel: '#f7f8fa',
    sidebar: '#f6f7f9',
    surface: '#f4f5f7',
    'surface-hover': '#e9eaee',
    card: '#ffffff',
    'card-selected': '#eef2f8',
    popover: '#ffffff',
    menu: '#ffffff',
    'menu-hover': '#eceef2',
    input: '#ffffff',
    'input-focused': '#ffffff',
    foreground: '#1c2024',
    'foreground-subtle': '#57606a',
    'foreground-subtlest': '#6a737d',
    'foreground-inverse': '#ffffff',
    border: '#e2e4e8',
    'border-hover': '#c9ccd2',
    'card-border': '#e2e4e8',
    'popover-border': '#d7dade',
    'input-border': '#c9ccd2',
    'input-border-hover': '#a9adb5',
    'input-border-focused': '#7a5c2e',
    success: '#15803d',
    'success-foreground': '#ffffff',
    warning: '#b45309',
    'warning-foreground': '#ffffff',
    destructive: '#b91c1c',
    'destructive-foreground': '#ffffff',
    'idle-task': '#0369a1',
    'idle-task-surface': '#e3eff8',
    'diff-added': '#e6ffec',
    'diff-added-foreground': '#116329',
    'diff-removed': '#ffebe9',
    'diff-removed-foreground': '#82071e',
    'interaction-ask-surface': '#e8f1fb',
    'interaction-ask-foreground': '#0369a1',
    'interaction-ask-fill': '#0369a1',
    'interaction-confirmation-surface': '#e6f4ea',
    'interaction-confirmation-foreground': '#116329',
    'workflow-rule': '#e8eaed',
    'workflow-trace': '#c9ccd2',
    'workflow-trace-strong': '#8c9199',
    toast: '#ffffff',
    tooltip: '#1c2024',
    'tooltip-foreground': '#ffffff',
    'tooltip-tag': '#e8eaed',
    'tooltip-tag-foreground': '#1c2024',
    tag: '#eceef1',
    'find-highlight': '#ffe8a3',
    'find-highlight-active': '#ffd72e',
    hover: '#e9eaee',
    selected: '#dde4ef',
    primary: '#7a5c2e',
    'primary-foreground': '#ffffff',
    secondary: '#eceef1',
  },
};

// ─── Contrast validation matrix (Phase 8.2) ─────────────────────────────────

interface Rule {
  name: string;
  fg: ColorToken;
  bg: ColorToken;
  min: number;
}

const TEXT = AA_TEXT;
const NON_TEXT = AA_NON_TEXT;

/** Foreground text pairs that must hold WCAG AA in every shipped theme. */
const CONTRAST_RULES: Rule[] = [
  // primary reading text across every surface
  ...(['background', 'background-alt', 'header', 'panel', 'sidebar', 'surface', 'surface-hover',
    'card', 'card-selected', 'popover', 'menu', 'menu-hover', 'input', 'tag', 'secondary',
    'accent', 'hover', 'selected', 'toast'] as ColorToken[]).map((bg) => ({
    name: `foreground on ${bg}`,
    fg: 'foreground' as ColorToken,
    bg,
    min: TEXT,
  })),
  // secondary text
  ...(['background', 'surface', 'card', 'popover', 'menu', 'header'] as ColorToken[]).map((bg) => ({
    name: `foreground-subtle on ${bg}`,
    fg: 'foreground-subtle' as ColorToken,
    bg,
    min: TEXT,
  })),
  // weak metadata (placeholders, hints) — large-text threshold
  ...(['background', 'surface'] as ColorToken[]).map((bg) => ({
    name: `foreground-subtlest on ${bg}`,
    fg: 'foreground-subtlest' as ColorToken,
    bg,
    min: NON_TEXT,
  })),
  // brand as link/emphasis text
  { name: 'brand on background', fg: 'brand', bg: 'background', min: TEXT },
  // primary button
  { name: 'primary-foreground on primary', fg: 'primary-foreground', bg: 'primary', min: TEXT },
  // semantic status fills (always paired with readable text)
  { name: 'success-foreground on success', fg: 'success-foreground', bg: 'success', min: TEXT },
  { name: 'warning-foreground on warning', fg: 'warning-foreground', bg: 'warning', min: TEXT },
  {
    name: 'destructive-foreground on destructive',
    fg: 'destructive-foreground',
    bg: 'destructive',
    min: TEXT,
  },
  // overlays
  { name: 'tooltip-foreground on tooltip', fg: 'tooltip-foreground', bg: 'tooltip', min: TEXT },
  {
    name: 'tooltip-tag-foreground on tooltip-tag',
    fg: 'tooltip-tag-foreground',
    bg: 'tooltip-tag',
    min: TEXT,
  },
  // diff must be readable with diff-specific tokens (never generic success colors)
  { name: 'diff-added-foreground on diff-added', fg: 'diff-added-foreground', bg: 'diff-added', min: TEXT },
  {
    name: 'diff-removed-foreground on diff-removed',
    fg: 'diff-removed-foreground',
    bg: 'diff-removed',
    min: TEXT,
  },
  // blocking interaction badges
  {
    name: 'interaction-ask-foreground on interaction-ask-surface',
    fg: 'interaction-ask-foreground',
    bg: 'interaction-ask-surface',
    min: TEXT,
  },
  {
    name: 'interaction-confirmation-foreground on interaction-confirmation-surface',
    fg: 'interaction-confirmation-foreground',
    bg: 'interaction-confirmation-surface',
    min: TEXT,
  },
  // inverse text on brand / status / fill tokens
  ...(['brand', 'success', 'warning', 'destructive', 'idle-task', 'interaction-ask-fill'] as ColorToken[]).map((bg) => ({
    name: `foreground-inverse on ${bg}`,
    fg: 'foreground-inverse' as ColorToken,
    bg,
    min: TEXT,
  })),
  // body text over find highlights
  { name: 'foreground on find-highlight', fg: 'foreground', bg: 'find-highlight', min: TEXT },
  { name: 'foreground on find-highlight-active', fg: 'foreground', bg: 'find-highlight-active', min: TEXT },
  // non-text: focus ring / input focus boundary must reach 3:1
  { name: 'input-border-focused on input', fg: 'input-border-focused', bg: 'input', min: NON_TEXT },
  // status indicators against the page background (3:1 UI threshold)
  ...(['success', 'warning', 'destructive', 'idle-task', 'primary'] as ColorToken[]).map((c) => ({
    name: `${c} on background`,
    fg: c as ColorToken,
    bg: 'background' as ColorToken,
    min: NON_TEXT,
  })),
];

/** Run the full contrast matrix against a theme. */
export function themeContrastChecks(theme: LordThemeDefinition): ContrastCheck[] {
  return CONTRAST_RULES.map((rule) =>
    checkContrast(rule.name, theme.tokens[rule.fg], theme.tokens[rule.bg], rule.min),
  );
}

/** Only the failing checks — empty means the theme is WCAG-valid. */
export function validateTheme(theme: LordThemeDefinition): ContrastCheck[] {
  return themeContrastChecks(theme).filter((c) => !c.pass);
}

// ─── Custom themes (Phase 8.2) ──────────────────────────────────────────────

/**
 * Create a custom theme by overriding tokens on a validated base.
 * Throws when an override breaks a WCAG rule or names an unknown token —
 * a custom theme ships only if its contrast validates.
 */
export function createCustomTheme(
  name: string,
  base: LordThemeDefinition,
  overrides: Partial<Record<ColorToken, string>>,
): LordThemeDefinition {
  for (const key of Object.keys(overrides)) {
    if (!(COLOR_TOKENS as readonly string[]).includes(key)) {
      throw new Error(`Unknown color token: ${key}`);
    }
  }
  const theme: LordThemeDefinition = {
    name,
    mode: 'custom',
    tokens: { ...base.tokens, ...overrides },
  };
  const failures = validateTheme(theme);
  if (failures.length > 0) {
    const detail = failures
      .map((f) => `${f.name}: ${f.ratio} < ${f.min} (${f.fg} on ${f.bg})`)
      .join('; ');
    throw new Error(`Theme "${name}" fails contrast validation — ${detail}`);
  }
  return theme;
}

// ─── Resolution & CSS emission (Phase 8.2) ──────────────────────────────────

export const BUILT_IN_THEMES: Record<'light' | 'dark', LordThemeDefinition> = {
  light: lightTheme,
  dark: darkTheme,
};

/** Resolve `system` mode against the OS preference. */
export function resolveThemeMode(
  mode: ThemeMode,
  prefersDark: boolean,
): LordThemeDefinition {
  if (mode === 'system') return prefersDark ? darkTheme : lightTheme;
  return BUILT_IN_THEMES[mode];
}

/**
 * Emit the `--color-*` variable block for a theme. Assigning this to
 * `:root` (or a `[data-theme]` selector) re-skins the whole app instantly
 * because every component reads variables — colors change, geometry does not.
 */
export function themeToCssVars(
  theme: LordThemeDefinition,
  selector = ':root',
  baseFontSize = DEFAULT_UI_FONT_SIZE,
): string {
  const lines = COLOR_TOKENS.map(
    (token) => `  --color-${token}: ${theme.tokens[token]};`,
  );
  return [
    `${selector} {`,
    ...lines,
    `  --ui-font-size: ${baseFontSize}px;`,
    `  ${fontScaleCssVars(baseFontSize).replace(/\n/g, '\n ')}`,
    `}`,
  ].join('\n');
}

// ─── Legacy exports (pre-Phase-8 shape, kept for compatibility) ─────────────

/** @deprecated Prefer `darkTheme.tokens` / `themeToCssVars`. */
export const lordTheme = {
  colors: {
    bg: darkTheme.tokens.background,
    surface: darkTheme.tokens.surface,
    surface2: darkTheme.tokens.popover,
    surface3: darkTheme.tokens['menu-hover'],
    border: darkTheme.tokens.border,
    borderStrong: darkTheme.tokens['border-hover'],
    text: darkTheme.tokens.foreground,
    textMuted: darkTheme.tokens['foreground-subtle'],
    textDim: darkTheme.tokens['foreground-subtlest'],
    accent: darkTheme.tokens.brand,
    accentDim: '#c8a97e1f',
    green: darkTheme.tokens.success,
    blue: darkTheme.tokens['icon-blue'],
    orange: darkTheme.tokens.warning,
    purple: '#a78bfa',
    error: darkTheme.tokens.destructive,
    warning: darkTheme.tokens.warning,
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

/** @deprecated Prefer `themeToCssVars(darkTheme)`. */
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
