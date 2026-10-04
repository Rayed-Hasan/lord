// LORD IDE — Radius Nesting Hierarchy (Phase 8.4)
// Radius follows the nesting of visible rounded containers, not component
// importance or layout depth. Pure functions — the lint and tests enforce
// the ZCode DESIGN.md radius spec.

import { RADIUS_HIERARCHY, RADIUS_MIN, type RadiusStep } from '../tokens/index.js';

// RADIUS_HIERARCHY / RADIUS_MIN / RadiusStep are exported from '../tokens'
// in the package barrel — imported here for the hierarchy helpers below.

/** Approved `rounded-2xl` exceptions from the DESIGN.md spec. */
export const RADIUS_2XL_EXCEPTIONS = [
  'chat-input-shell',
  'conversation-status-panel',
  'toast',
  'brand-icon-backplate',
  'dialog-shell',
] as const;

export type RadiusException = (typeof RADIUS_2XL_EXCEPTIONS)[number];

/** Menu/overlay shells restart the hierarchy at `rounded-lg`. */
export const MENU_SHELL_RADIUS: RadiusStep = 'rounded-lg';
export const MENU_ITEM_RADIUS: RadiusStep = 'rounded-md';
/** Dropdown/context/select option hover backgrounds. */
export const DIALOG_SHELL_RADIUS = 'rounded-2xl';

/**
 * Radius for the first and each nested rounded container.
 * depth 0 → rounded-xl, then lg → md → sm (minimum).
 */
export function containerRadius(depth: number): RadiusStep {
  if (depth < 0) throw new Error(`Radius depth must be >= 0, got ${depth}`);
  const idx = Math.min(depth, RADIUS_HIERARCHY.length - 1);
  return RADIUS_HIERARCHY[idx]!;
}

/** Which radius level a nested container is at, given its parent's radius. */
export function nextRadiusLevel(parent: RadiusStep | null): RadiusStep {
  if (parent === null) return RADIUS_HIERARCHY[0]!; // first rounded container
  const idx = RADIUS_HIERARCHY.indexOf(parent);
  if (idx === -1) return RADIUS_MIN;
  return RADIUS_HIERARCHY[Math.min(idx + 1, RADIUS_HIERARCHY.length - 1)]!;
}

/** Basic controls (buttons, inputs, select triggers) per the control table. */
export function controlRadius(nearestParent: RadiusStep | 'none'): RadiusStep {
  if (nearestParent === 'none') return 'rounded-lg';
  switch (nearestParent) {
    case 'rounded-xl':
      return 'rounded-lg';
    case 'rounded-lg':
      return 'rounded-md';
    case 'rounded-md':
    case 'rounded-sm':
      return 'rounded-sm';
    default:
      return 'rounded-lg';
  }
}

/**
 * Menus, context menus, and select popovers: independent `rounded-lg` shells
 * with `rounded-md` option rows; nested controls inside options use `rounded-sm`.
 * Overlay radius does not inherit the trigger's parent hierarchy.
 */
export function menuRadius(kind: 'shell' | 'item' | 'nested'): RadiusStep {
  switch (kind) {
    case 'shell':
      return MENU_SHELL_RADIUS;
    case 'item':
      return MENU_ITEM_RADIUS;
    case 'nested':
      return 'rounded-sm';
  }
}

/** Dialog shells are `rounded-2xl`; content restarts at `rounded-xl`. */
export function dialogRadius(kind: 'shell' | 'content'): string {
  return kind === 'shell' ? DIALOG_SHELL_RADIUS : containerRadius(0);
}

/**
 * `rounded-full` is reserved for deliberate pills/circles — buttons, tags,
 * counters, and icon buttons do not qualify merely by component type.
 */
export function allowsFullRadius(component: string, deliberateShape = false): boolean {
  if (deliberateShape) return true;
  return ['avatar', 'pill', 'switch-thumb', 'spinner', 'status-dot'].includes(component);
}

export interface RadiusAuditEntry {
  /** Container or component identity. */
  component: string;
  /** Radius class actually applied. */
  applied: string;
  /** Radius the hierarchy prescribes. */
  expected: string;
}

/**
 * Audit applied radii against the hierarchy. Layout regions and ordinary
 * wrappers do not count as levels — callers pass only *visible rounded
 * containers* with their true nesting depth.
 */
export function auditRadius(
  entries: Array<{ component: string; depth: number; applied: string; shell?: 'menu' | 'dialog' }>,
): { entries: RadiusAuditEntry[]; violations: RadiusAuditEntry[] } {
  const results: RadiusAuditEntry[] = [];
  for (const e of entries) {
    let expected: string;
    if (e.shell === 'menu') expected = menuRadius('shell');
    else if (e.shell === 'dialog') expected = dialogRadius('shell');
    else if (e.applied === 'rounded-2xl' && (RADIUS_2XL_EXCEPTIONS as readonly string[]).includes(e.component)) {
      expected = e.applied;
    } else expected = containerRadius(e.depth);
    results.push({ component: e.component, applied: e.applied, expected });
  }
  return {
    entries: results,
    violations: results.filter((r) => r.applied !== r.expected),
  };
}
