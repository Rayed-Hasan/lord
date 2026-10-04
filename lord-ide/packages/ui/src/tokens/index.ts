// LORD IDE — Design Token System (Phase 8.1)
// The mandatory repository-wide token vocabulary: `text-ui-*` typography
// scale, semantic color token names, 4px spacing rhythm, and the lint that
// keeps ad-hoc values out of the UI. ZCode DESIGN.md complete spec inspired.

// ─── Typography scale (Phase 8.1) ────────────────────────────────────────────

/** Default interface font size driven by the Appearance setting (`--ui-font-size`). */
export const DEFAULT_UI_FONT_SIZE = 14;

/**
 * The dedicated `text-ui-*` scale. Every application UI string must use one
 * of these tokens; Tailwind's built-in `text-base`/`text-sm`/`text-xs` and
 * arbitrary `text-[13px]` values are design-system defects.
 *
 * Formulas follow ZCode DESIGN.md relative to `--ui-font-size` (default 14px):
 *   xl +4 · lg +2 · base 0 · caption -1 · sm -2 · xs -4 · 2xs -5
 */
export const UI_FONT_TOKENS = {
  'text-ui-xl': 4,
  'text-ui-lg': 2,
  'text-ui-base': 0,
  'text-ui-caption': -1,
  'text-ui-sm': -2,
  'text-ui-xs': -4,
  'text-ui-2xs': -5,
} as const;

export type UiFontToken = keyof typeof UI_FONT_TOKENS;

/** Restricted 16px token: iOS focus-zoom floor for mobile Web inputs only. */
export const MOBILE_INPUT_SAFE_PX = 16;

/** Compute the pixel size of every `text-ui-*` token for a given base size. */
export function uiFontScale(base = DEFAULT_UI_FONT_SIZE): Record<UiFontToken, number> {
  const out = {} as Record<UiFontToken, number>;
  for (const [token, delta] of Object.entries(UI_FONT_TOKENS) as Array<[UiFontToken, number]>) {
    out[token] = base + delta;
  }
  return out;
}

/**
 * Type roles map content roles → font tokens. Choose a token by content role,
 * never by isolated visual preference.
 */
export const TYPE_ROLES = {
  'heading-1': 'text-ui-xl',
  'heading-2': 'text-ui-lg',
  'heading-3': 'text-ui-base',
  'heading-4': 'text-ui-base',
  'heading-5': 'text-ui-base',
  'heading-6': 'text-ui-base',
  body: 'text-ui-base',
  'body-compact': 'text-ui-caption',
  button: 'text-ui-base',
  'section-title': 'text-ui-base',
  'secondary-copy': 'text-ui-sm',
  'helper-text': 'text-ui-sm',
  'tooltip-copy': 'text-ui-sm',
  'inline-code': 'text-ui-sm',
  'tooltip-shortcut': 'text-ui-xs',
  badge: 'text-ui-xs',
  counter: 'text-ui-xs',
  'weak-metadata': 'text-ui-xs',
} as const;

export type TypeRole = keyof typeof TYPE_ROLES;

export function fontTokenForRole(role: TypeRole): UiFontToken {
  return TYPE_ROLES[role];
}

/**
 * Heading weight hierarchy: h3-h6 share `text-ui-base`, weights distinguish.
 * h3/h4 semibold, h5 medium, h6 normal.
 */
export const HEADING_WEIGHTS: Record<'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6', string> = {
  h1: 'font-semibold',
  h2: 'font-semibold',
  h3: 'font-semibold',
  h4: 'font-semibold',
  h5: 'font-medium',
  h6: 'font-normal',
};

// ─── Spacing (Phase 8.1) ─────────────────────────────────────────────────────

/** Base spacing unit: 4px. */
export const SPACING_BASE = 4;

/** Recommended spacing rhythm (px) from ZCode DESIGN.md. */
export const SPACING_RHYTHM = {
  /** tight icon/text spacing */
  tight: 4,
  /** compact control padding and inline gaps */
  compact: 8,
  /** dense list items and menu rows */
  dense: 12,
  /** standard card and panel padding */
  panel: 16,
  /** larger sections or dialog interiors */
  section: 24,
} as const;

/** Workspace frame gap between resizable panels (transparent 4px hit area). */
export const PANEL_GAP_PX = 4;
/** Visible resize-indicator line width on hover/focus/drag. */
export const RESIZE_INDICATOR_PX = 2;

/** All spacing values must be a multiple of the 4px base unit. */
export function isSpacingRhythm(px: number): boolean {
  return Number.isInteger(px) && px >= 0 && px % SPACING_BASE === 0;
}

// ─── Semantic color tokens (Phase 8.1) ───────────────────────────────────────

/**
 * The canonical semantic color token names. Components reference these —
 * never raw hex/rgba values. Maps 1:1 to `--color-<name>` CSS variables.
 */
export const COLOR_TOKENS = [
  // core
  'brand',
  'icon-blue',
  'accent',
  'background',
  'background-alt',
  'header',
  'panel',
  'sidebar',
  'surface',
  'surface-hover',
  'card',
  'card-selected',
  'popover',
  'menu',
  'menu-hover',
  'input',
  'input-focused',
  // text
  'foreground',
  'foreground-subtle',
  'foreground-subtlest',
  'foreground-inverse',
  // borders
  'border',
  'border-hover',
  'card-border',
  'popover-border',
  'input-border',
  'input-border-hover',
  'input-border-focused',
  // semantic feedback
  'success',
  'success-foreground',
  'warning',
  'warning-foreground',
  'destructive',
  'destructive-foreground',
  'idle-task',
  'idle-task-surface',
  'diff-added',
  'diff-added-foreground',
  'diff-removed',
  'diff-removed-foreground',
  // blocking interactions
  'interaction-ask-surface',
  'interaction-ask-foreground',
  'interaction-ask-fill',
  'interaction-confirmation-surface',
  'interaction-confirmation-foreground',
  // workflow timeline (feature-scoped)
  'workflow-rule',
  'workflow-trace',
  'workflow-trace-strong',
  // overlays / utility
  'toast',
  'tooltip',
  'tooltip-foreground',
  'tooltip-tag',
  'tooltip-tag-foreground',
  'tag',
  'find-highlight',
  'find-highlight-active',
  'hover',
  'selected',
  'primary',
  'primary-foreground',
  'secondary',
] as const;

export type ColorToken = (typeof COLOR_TOKENS)[number];

export const isColorToken = (name: string): name is ColorToken =>
  (COLOR_TOKENS as readonly string[]).includes(name);

/** Semantic status tokens paired with readable text (never color alone). */
export const STATUS_TOKENS = {
  success: { color: 'success', foreground: 'success-foreground' },
  warning: { color: 'warning', foreground: 'warning-foreground' },
  destructive: { color: 'destructive', foreground: 'destructive-foreground' },
  idle: { color: 'idle-task', foreground: 'foreground-inverse' },
} as const;

export type StatusTone = keyof typeof STATUS_TOKENS;

// ─── Radius (Phase 8.4 preview — hierarchy lives in components/radius) ───────

/** Radius step-down order from first rounded container to minimum. */
export const RADIUS_HIERARCHY = ['rounded-xl', 'rounded-lg', 'rounded-md', 'rounded-sm'] as const;
export type RadiusStep = (typeof RADIUS_HIERARCHY)[number];
/** `rounded-sm` is the minimum radius for rounded containers. */
export const RADIUS_MIN: RadiusStep = 'rounded-sm';

// ─── Token lint (Phase 8.1 / success criterion: zero ad-hoc colors) ──────────

const AD_HOC_COLOR_PATTERNS: RegExp[] = [
  /#[0-9a-fA-F]{3,8}\b/g, // raw hex
  /rgba?\(/g, // raw rgb/rgba
  /hsla?\(/g, // raw hsl/hsla
  /\b(?:bg|text|border|fill|stroke|ring|shadow)-\[\s*['"]?#/gi, // arbitrary hex utility
];

/** Ad-hoc font sizes: built-in text-sm/base/xs or arbitrary `text-[13px]`. */
const AD_HOC_FONT_PATTERN = /(?:^|[\s"'`])(?:text-(?:base|sm|xs|lg|xl|2xl|3xl)|text-\[\d+(?:\.\d+)?px\])/;

/** Bare `rounded` (ambiguous) or radius values outside the approved system. */
const AD_HOC_RADIUS_PATTERN =
  /(?:^|[\s"'`])rounded(?![\w-])|rounded-(?:3xl|4xl|5xl)/;

export interface TokenViolation {
  kind: 'color' | 'font-size' | 'radius';
  match: string;
}

/**
 * Lint a class list / style snippet for design-system violations.
 * Used by tests and the dev-time token audit so "zero ad-hoc color values"
 * is an enforced invariant, not a review convention.
 */
export function auditTokens(source: string): TokenViolation[] {
  const violations: TokenViolation[] = [];

  for (const pattern of AD_HOC_COLOR_PATTERNS) {
    for (const m of source.matchAll(pattern)) {
      violations.push({ kind: 'color', match: m[0] });
    }
  }

  const font = AD_HOC_FONT_PATTERN.exec(source);
  if (font) violations.push({ kind: 'font-size', match: font[0].trim() });

  const radius = AD_HOC_RADIUS_PATTERN.exec(source);
  if (radius) violations.push({ kind: 'radius', match: radius[0].trim() });

  return violations;
}

/** Build the `text-ui-*` CSS variables for the Appearance setting. */
export function fontScaleCssVars(base = DEFAULT_UI_FONT_SIZE): string {
  const scale = uiFontScale(base);
  return Object.entries(scale)
    .map(([token, px]) => `  --${token.replace(/^text-/, '')}: ${px}px;`)
    .join('\n');
}
