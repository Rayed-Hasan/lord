// LORD IDE — Workspace Layout System (Phase 8.5)
// Resizable panel frames with 4px transparent gap handles, 2px indicator
// lines on hover/focus/drag, min-size clamping, and independent scroll
// regions per frame. Pure geometry — the renderer applies the numbers.
// ZCode workspace layout spec inspired.

import { PANEL_GAP_PX, RESIZE_INDICATOR_PX } from '../tokens/index.js';

// PANEL_GAP_PX / RESIZE_INDICATOR_PX are exported from '../tokens' in the
// package barrel — imported here for the handle geometry below.

export type SplitDirection = 'row' | 'column';

export interface LayoutFrame {
  id: string;
  /** Pixel size along the parent's main axis. */
  size: number;
  /** Minimum size the frame may be squeezed to (px). */
  minSize: number;
  /** Frames own their scroll region (`overflow: auto` + `min-h-0`). */
  scroll?: boolean;
  collapsible?: boolean;
}

export interface Split {
  id: string;
  direction: SplitDirection;
  children: LayoutFrame[];
  /** Gap between children — always 4px per the workspace spec. */
  gap: number;
  /** Total extent along the main axis (px). */
  extent: number;
}

export interface WorkspaceLayout {
  root: Split;
  /** Region id → whether it is currently visible (sidebar/terminal/agent pane). */
  regions: Record<string, boolean>;
}

/** The resize handle: transparent 4px hit area centered in the gap. */
export interface ResizeHandle {
  /** Split that owns the handle. */
  splitId: string;
  /** Index of the frame before the gap (resize children[i] vs children[i+1]). */
  index: number;
  /** The 4px transparent hit area. */
  hitArea: number;
  /** 2px visible indicator shown on hover/focus/drag. */
  indicator: number;
  orientation: 'vertical' | 'horizontal';
}

export function createSplit(
  id: string,
  direction: SplitDirection,
  children: LayoutFrame[],
  extent: number,
): Split {
  return { id, direction, children, gap: PANEL_GAP_PX, extent };
}

/** Default desktop IDE layout: sidebar | editor+terminal | agent pane. */
export function defaultWorkspace(extent = 1440): WorkspaceLayout {
  // proportional targets, then exact fill so sizes sum to extent − gaps
  const sidebar = Math.round(extent * 0.18);
  const agent = Math.round(extent * 0.24);
  const content = extent - PANEL_GAP_PX * 2;
  const center = content - sidebar - agent;
  return {
    root: createSplit(
      'workspace',
      'row',
      [
        { id: 'sidebar', size: sidebar, minSize: 180, scroll: true, collapsible: true },
        { id: 'center', size: center, minSize: 320 },
        { id: 'agent', size: agent, minSize: 260, scroll: true, collapsible: true },
      ],
      extent,
    ),
    regions: { sidebar: true, terminal: false, agent: true },
  };
}

/** Total gap pixels consumed by a split. */
export function gapTotal(split: Split): number {
  return Math.max(0, split.children.length - 1) * split.gap;
}

/**
 * Distribute the split's content extent across frames proportionally to
 * their current sizes. Sizes always sum to extent − gaps.
 */
export function normalizeSizes(split: Split): Split {
  const content = split.extent - gapTotal(split);
  const total = split.children.reduce((sum, c) => sum + c.size, 0);
  if (total <= 0 || content <= 0) return split;
  const scale = content / total;
  return {
    ...split,
    children: split.children.map((c) => ({ ...c, size: Math.round(c.size * scale) })),
  };
}

/**
 * Drag the handle after `index` by `delta` px. The pair shares the delta:
 * the left/top frame grows, the right/bottom shrinks, clamped so neither
 * frame crosses its minSize. Returns the updated split (sizes normalized).
 */
export function resizeSplit(split: Split, index: number, delta: number): Split {
  const a = split.children[index];
  const b = split.children[index + 1];
  if (!a || !b) return split;

  // Clamp so neither side of the handle crosses its minSize:
  // positive delta grows `a` and shrinks `b` (limited by b's minSize),
  // negative delta shrinks `a` (limited by a's minSize).
  const d = Math.max(
    Math.min(delta, b.size - b.minSize),
    -(a.size - a.minSize),
  );

  const children = split.children.map((c, i) => {
    if (i === index) return { ...c, size: c.size + d };
    if (i === index + 1) return { ...c, size: c.size - d };
    return c;
  });
  return normalizeSizes({ ...split, children });
}

/** Collapse a collapsible frame to zero (toggle). Restores to minSize × 1.5. */
export function toggleRegion(layout: WorkspaceLayout, regionId: string): WorkspaceLayout {
  const visible = !layout.regions[regionId];
  const regions = { ...layout.regions, [regionId]: visible };
  let root = layout.root;
  const idx = root.children.findIndex((c) => c.id === regionId);
  if (idx >= 0) {
    const frame = root.children[idx]!;
    const children = root.children.map((c, i) => {
      if (i !== idx) return c;
      return visible
        ? { ...c, size: Math.max(c.size, Math.round(frame.minSize * 1.5)) }
        : { ...c, size: 0 };
    });
    root = normalizeSizes({ ...root, children });
  }
  return { ...layout, regions, root };
}

/** All resize handles of a split (transparent 4px hit areas in each gap). */
export function handlesFor(split: Split): ResizeHandle[] {
  const orientation =
    split.direction === 'row' ? ('vertical' as const) : ('horizontal' as const);
  return split.children.slice(0, -1).map((_, index) => ({
    splitId: split.id,
    index,
    hitArea: PANEL_GAP_PX,
    indicator: RESIZE_INDICATOR_PX,
    orientation,
  }));
}

/** CSS classes for a frame: independent scroll region semantics. */
export function frameClasses(frame: LayoutFrame): string {
  const scroll = frame.scroll
    ? 'min-h-0 min-w-0 overflow-y-auto overflow-x-hidden'
    : 'min-h-0 min-w-0 overflow-hidden';
  return frame.size === 0 ? 'hidden' : `shrink-0 ${scroll}`;
}

/** CSS for a resize handle: transparent 4px hit area, 2px indicator line. */
export function handleClasses(active: boolean): string {
  const line = active
    ? 'bg-[var(--color-foreground-subtlest)]/50'
    : 'bg-transparent hover:bg-[var(--color-foreground-subtlest)]/50 focus-visible:bg-[var(--color-foreground-subtlest)]/50';
  return ['relative z-10 shrink-0', `w-[${PANEL_GAP_PX}px]`, line].join(' ');
}

/** Pure geometry: pixel sizes for each frame after gaps. */
export function frameSizes(split: Split): Array<{ id: string; size: number }> {
  return split.children.map((c) => ({ id: c.id, size: c.size }));
}
