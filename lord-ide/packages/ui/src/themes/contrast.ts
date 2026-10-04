// LORD IDE — WCAG contrast utilities (Phase 8.2 / 8.9)
// Shared by theme validation and the a11y audit. Pure functions, no DOM.

/** Parse `#rgb`, `#rrggbb`, or `#rrggbbaa` (alpha ignored) into RGB 0-255. */
export function parseHex(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3 || h.length === 4) {
    h = h
      .split('')
      .slice(0, 3)
      .map((c) => c + c)
      .join('');
  }
  if (h.length !== 6 || /[^0-9a-fA-F]/.test(h)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

/** WCAG relative luminance of an sRGB color. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  const channel = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.x contrast ratio between two colors (1 … 21). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export type ContrastLevel = 'AAA' | 'AA' | 'AA-large' | 'fail';

/** Grade a contrast ratio against WCAG 2.2 thresholds. */
export function gradeContrast(ratio: number, largeText = false): ContrastLevel {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (largeText && ratio >= 3) return 'AA-large';
  if (ratio >= 3) return 'AA-large';
  return 'fail';
}

/** Minimum ratio for normal body text (WCAG AA). */
export const AA_TEXT = 4.5;
/** Minimum ratio for large text (≥18.66px bold or ≥24px). */
export const AA_LARGE_TEXT = 3;
/** Minimum ratio for UI component boundaries and focus indicators. */
export const AA_NON_TEXT = 3;

export interface ContrastCheck {
  name: string;
  fg: string;
  bg: string;
  min: number;
  ratio: number;
  pass: boolean;
}

/** Evaluate a named foreground/background pair against a minimum ratio. */
export function checkContrast(
  name: string,
  fg: string,
  bg: string,
  min: number = AA_TEXT,
): ContrastCheck {
  const ratio = contrastRatio(fg, bg);
  return { name, fg, bg, min, ratio: Math.round(ratio * 100) / 100, pass: ratio >= min };
}
