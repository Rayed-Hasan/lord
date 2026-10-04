// LORD IDE — Accessibility & i18n (Phase 8.9)
// WCAG contrast auditing, semantic focus rings, status color+text pairing
// (never color alone), and translation-tolerant layout helpers.
// ZCode a11y/i18n rules inspired.

import {
  checkContrast,
  type ContrastCheck,
} from '../themes/contrast.js';
import { STATUS_TOKENS, type StatusTone } from '../tokens/index.js';

// ─── Contrast audit ─────────────────────────────────────────────────────────

/**
 * Audit a theme's foreground/background pairs for WCAG AA.
 * `text` pairs require 4.5:1; `ui` boundaries require 3:1.
 */
export function auditContrast(
  pairs: Array<{ name: string; fg: string; bg: string; kind?: 'text' | 'ui' | 'large' }>,
): ContrastCheck[] {
  const minFor = (kind: 'text' | 'ui' | 'large' | undefined): number =>
    kind === 'ui' ? 3 : kind === 'large' ? 3 : 4.5;
  return pairs.map((p) => checkContrast(p.name, p.fg, p.bg, minFor(p.kind)));
}

// ─── Focus rings ────────────────────────────────────────────────────────────

/**
 * Semantic focus ring: visible in every theme, 3:1 against the surface.
 * Use `focus-visible:` with these classes — never remove outlines.
 */
export const FOCUS_RING_CLASSES =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-background)]';

/** Focus ring token pair for custom surfaces (returns CSS variable names). */
export function focusRingTokens(): { ring: string; offset: string } {
  return { ring: 'var(--color-primary)', offset: 'var(--color-background)' };
}

// ─── Status: color + text, never color alone ────────────────────────────────

export interface StatusDescriptor {
  tone: StatusTone;
  /** CSS color token for the indicator fill. */
  colorToken: string;
  /** CSS color token for text on the fill. */
  foregroundToken: string;
  /** Accessible text — status must never be conveyed by color alone. */
  label: string;
  /** icon glyph doubling the color cue. */
  icon: string;
}

const TONE_ICONS: Record<StatusTone, string> = {
  success: '✓',
  warning: '⚠',
  destructive: '✕',
  idle: '⏸',
};

/**
 * Build a status presentation that always carries readable text and a
 * glyph alongside the color, per "never by color alone".
 */
export function describeStatus(tone: StatusTone, text: string): StatusDescriptor {
  return {
    tone,
    colorToken: `var(--color-${STATUS_TOKENS[tone].color})`,
    foregroundToken: `var(--color-${STATUS_TOKENS[tone].foreground})`,
    label: text,
    icon: TONE_ICONS[tone],
  };
}

// ─── i18n: translation-tolerant layout ──────────────────────────────────────

/**
 * Approximate width expansion factors per language vs English baseline.
 * Layouts must tolerate these multipliers without truncating meaning.
 */
export const TRANSLATION_EXPANSION: Record<string, number> = {
  en: 1.0,
  de: 1.35, // German compounds
  fr: 1.2,
  es: 1.2,
  it: 1.15,
  pt: 1.15,
  ru: 1.1,
  ja: 1.0,
  zh: 0.85,
  ko: 1.0,
  ar: 1.0,
};

/**
 * Estimated rendered width (px) of a label at a given font size, expanded
 * for the target locale. Conservative: avg glyph ≈ 0.55em for latin.
 */
export function estimateLabelWidth(
  text: string,
  fontSizePx: number,
  locale = 'en',
): number {
  const factor = TRANSLATION_EXPANSION[locale] ?? 1.1;
  return Math.ceil(text.length * fontSizePx * 0.55 * factor);
}

/**
 * Check that a fixed-width slot tolerates the label in every supported
 * locale — flags layouts that only work for short English labels.
 */
export function fitsAllLocales(
  text: string,
  fontSizePx: number,
  maxWidthPx: number,
  locales: string[] = Object.keys(TRANSLATION_EXPANSION),
): { fits: boolean; worst: { locale: string; width: number } } {
  let worst = { locale: 'en', width: 0 };
  for (const locale of locales) {
    const width = estimateLabelWidth(text, fontSizePx, locale);
    if (width > worst.width) worst = { locale, width };
  }
  return { fits: worst.width <= maxWidthPx, worst };
}

// ─── Semantic markup helpers ────────────────────────────────────────────────

/** ARIA live-region politeness levels for status announcements. */
export const LIVE_REGION = {
  /** Errors, failures — interrupt. */
  assertive: { 'aria-live': 'assertive', role: 'alert' as const },
  /** Status updates — polite. */
  polite: { 'aria-live': 'polite', role: 'status' as const },
} as const;

/**
 * Icon-only control must carry an accessible name — returns the props to
 * spread, or throws in development when `label` is empty (icon-only meaning
 * without a text label is a design-system defect when a label is practical).
 */
export function iconOnlyProps(label: string): { 'aria-label': string; title: string } {
  if (!label.trim()) {
    throw new Error('Icon-only controls require an accessible name');
  }
  return { 'aria-label': label, title: label };
}
