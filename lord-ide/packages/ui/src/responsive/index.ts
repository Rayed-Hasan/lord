// LORD IDE — Responsive Behavior (Phase 8.7)
// Desktop-first with a functional mobile Web fallback. Breakpoints change
// layout, width, visibility, and density — never the semantic identity of a
// component, and never by hiding core workflows.
// ZCode responsive rules inspired.

export interface Breakpoint {
  name: string;
  /** Inclusive lower bound (px). */
  min: number;
}

/** Desktop-first ladder: base styles target desktop, enhancements downward. */
export const BREAKPOINTS = [
  { name: 'mobile', min: 0 },
  { name: 'tablet', min: 640 },
  { name: 'desktop', min: 1024 },
  { name: 'wide', min: 1440 },
] as const satisfies readonly Breakpoint[];

export type BreakpointName = (typeof BREAKPOINTS)[number]['name'];

/** Active breakpoint for a viewport width (desktop-first). */
export function breakpointFor(width: number): BreakpointName {
  let current: BreakpointName = 'mobile';
  for (const bp of BREAKPOINTS) {
    if (width >= bp.min) current = bp.name;
  }
  return current;
}

export interface LayoutProfile {
  breakpoint: BreakpointName;
  /** Sidebar docked | overlay (tablet) | drawer (mobile). */
  sidebarMode: 'docked' | 'overlay' | 'drawer';
  /** Agent pane visible by default. */
  agentPane: boolean;
  /** Bottom terminal available. */
  terminal: boolean;
  /** Editor is single-column. */
  singleColumn: boolean;
  /** Compact density (tighter spacing rows). */
  compact: boolean;
}

/**
 * Layout decisions per breakpoint. Core workflows (editor, agent chat,
 * terminal, command palette) remain reachable at every width — the mobile
 * fallback moves them into drawers rather than hiding them.
 */
export function layoutProfile(width: number): LayoutProfile {
  const breakpoint = breakpointFor(width);
  switch (breakpoint) {
    case 'mobile':
      return {
        breakpoint,
        sidebarMode: 'drawer',
        agentPane: false, // available via tab, not hidden
        terminal: true,
        singleColumn: true,
        compact: true,
      };
    case 'tablet':
      return {
        breakpoint,
        sidebarMode: 'overlay',
        agentPane: true,
        terminal: true,
        singleColumn: true,
        compact: true,
      };
    case 'desktop':
      return {
        breakpoint,
        sidebarMode: 'docked',
        agentPane: true,
        terminal: true,
        singleColumn: false,
        compact: false,
      };
    case 'wide':
      return {
        breakpoint,
        sidebarMode: 'docked',
        agentPane: true,
        terminal: true,
        singleColumn: false,
        compact: false,
      };
  }
}

/**
 * Core workflows that must never be hidden at any breakpoint.
 * Used by the responsive audit to catch desktop-only affordances.
 */
export const CORE_WORKFLOWS = [
  'open-file',
  'edit-code',
  'agent-chat',
  'command-palette',
  'terminal',
  'git-status',
] as const;

export type CoreWorkflow = (typeof CORE_WORKFLOWS)[number];

/** Workflows reachable at a breakpoint (all of them, by design). */
export function availableWorkflows(width: number): CoreWorkflow[] {
  void breakpointFor(width); // every breakpoint keeps every core workflow
  return [...CORE_WORKFLOWS];
}

export interface ResponsiveClassRule {
  /** e.g. 'sidebar-width' */
  property: string;
  /** Mobile-first min-width rules the renderer emits. */
  styles: Array<{ at: BreakpointName; css: string }>;
}

/**
 * Emit min-width style rules for a property — the base rule targets mobile,
 * each breakpoint enhances. Keeps semantic component identity stable across
 * widths (only max-width/grid/flex/visibility change).
 */
export function responsiveRules(
  property: string,
  perBreakpoint: Partial<Record<BreakpointName, string>>,
): ResponsiveClassRule {
  const styles: ResponsiveClassRule['styles'] = [];
  for (const bp of BREAKPOINTS) {
    const css = perBreakpoint[bp.name];
    if (css) styles.push({ at: bp.name, css });
  }
  return { property, styles };
}
