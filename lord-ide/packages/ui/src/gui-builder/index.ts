// LORD IDE — Visual GUI Builder (Phase 8.10)
// Matisse-style drag-and-drop interface designer: a component tree with
// container constraints, drop-target resolution, selection, and code
// generation that emits token-only markup (the generated code passes the
// token lint by construction). NetBeans Matisse concept inspired.

import {
  containerRadius,
  controlRadius,
  dialogRadius,
  menuRadius,
} from '../components/radius.js';
import type { RadiusStep } from '../tokens/index.js';

// ─── Component catalogue ────────────────────────────────────────────────────

export type WidgetKind =
  | 'window'
  | 'panel'
  | 'row'
  | 'column'
  | 'card'
  | 'button'
  | 'input'
  | 'label'
  | 'tabs'
  | 'menu'
  | 'dialog'
  | 'list'
  | 'image';

export interface WidgetSpec {
  kind: WidgetKind;
  label: string;
  group: 'layout' | 'input' | 'display' | 'overlay';
  /** Children allowed? */
  container: boolean;
  /** Only these kinds may be dropped inside (undefined = any). */
  accepts?: WidgetKind[];
}

export const WIDGET_CATALOG: WidgetSpec[] = [
  { kind: 'panel', label: 'Panel', group: 'layout', container: true },
  { kind: 'row', label: 'Row', group: 'layout', container: true },
  { kind: 'column', label: 'Column', group: 'layout', container: true },
  { kind: 'card', label: 'Card', group: 'display', container: true, accepts: ['label', 'button', 'input', 'image', 'list'] },
  { kind: 'list', label: 'List', group: 'display', container: true, accepts: ['label', 'button'] },
  { kind: 'tabs', label: 'Tabs', group: 'layout', container: true, accepts: ['panel', 'column', 'row', 'label'] },
  { kind: 'button', label: 'Button', group: 'input', container: false },
  { kind: 'input', label: 'Input', group: 'input', container: false },
  { kind: 'label', label: 'Label', group: 'display', container: false },
  { kind: 'image', label: 'Image', group: 'display', container: false },
  { kind: 'menu', label: 'Menu', group: 'overlay', container: true, accepts: ['button', 'label'] },
  { kind: 'dialog', label: 'Dialog', group: 'overlay', container: true, accepts: ['label', 'input', 'button'] },
  { kind: 'window', label: 'Window', group: 'overlay', container: true },
];

export function widgetSpec(kind: WidgetKind): WidgetSpec {
  const spec = WIDGET_CATALOG.find((w) => w.kind === kind);
  if (!spec) throw new Error(`Unknown widget: ${kind}`);
  return spec;
}

// ─── Component tree ─────────────────────────────────────────────────────────

export interface GadgetNode {
  id: string;
  kind: WidgetKind;
  /** User-visible text / placeholder. */
  text?: string;
  props: Record<string, string>;
  children: GadgetNode[];
}

export interface GadgetTree {
  root: GadgetNode;
  selectedId: string | null;
}

let idCounter = 0;
function nextId(kind: WidgetKind): string {
  return `${kind}-${++idCounter}`;
}

export function createNode(kind: WidgetKind, text?: string): GadgetNode {
  widgetSpec(kind); // validate
  const node: GadgetNode = { id: nextId(kind), kind, props: {}, children: [] };
  if (text !== undefined) node.text = text;
  return node;
}

export function createBuilder(initial: WidgetKind = 'window'): GadgetTree {
  return { root: createNode(initial), selectedId: null };
}

/** Depth-first find of a node by id. */
export function findNode(root: GadgetNode, id: string): GadgetNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

/** Parent of `id`, or null when `id` is the root. */
export function findParent(root: GadgetNode, id: string): GadgetNode | null {
  for (const child of root.children) {
    if (child.id === id) return root;
    const hit = findParent(child, id);
    if (hit) return hit;
  }
  return null;
}

export interface DropResult {
  tree: GadgetTree;
  ok: boolean;
  reason?: string;
}

/**
 * Drop a widget (new or moved) into `parentId` at `index`.
 * Enforces container constraints: cycles, leaf nodes, and `accepts` lists.
 */
export function dropNode(
  tree: GadgetTree,
  parentId: string,
  index: number,
  payload: { kind: WidgetKind; existingId?: string },
): DropResult {
  const parent = findNode(tree.root, parentId);
  if (!parent) return { tree, ok: false, reason: 'Unknown drop target' };

  const spec = widgetSpec(parent.kind);
  if (!spec.container) return { tree, ok: false, reason: `${spec.label} cannot contain children` };

  const moving = payload.existingId ? findNode(tree.root, payload.existingId) : null;
  if (payload.existingId) {
    if (!moving) return { tree, ok: false, reason: 'Unknown node' };
    if (moving.id === parent.id) return { tree, ok: false, reason: 'Cannot drop into itself' };
    if (findNode(moving, parent.id)) return { tree, ok: false, reason: 'Cannot drop into a descendant' };
    if (parent.kind !== 'window' && moving.kind === 'window') {
      return { tree, ok: false, reason: 'Window cannot nest' };
    }
  }

  if (spec.accepts && !spec.accepts.includes(payload.kind)) {
    return { tree, ok: false, reason: `${spec.label} accepts: ${spec.accepts.join(', ')}` };
  }

  const root = cloneNode(tree.root);
  const liveParent = findNode(root, parentId)!;

  let node: GadgetNode;
  if (moving) {
    node = cloneNode(moving);
    const oldParent = findParent(root, moving.id);
    if (oldParent) {
      const i = oldParent.children.findIndex((c) => c.id === moving.id);
      oldParent.children.splice(i, 1);
    }
  } else {
    node = createNode(payload.kind);
  }

  const at = Math.max(0, Math.min(index, liveParent.children.length));
  liveParent.children.splice(at, 0, node);
  return { tree: { root, selectedId: node.id }, ok: true };
}

/** Remove a node (root is not removable). */
export function removeNode(tree: GadgetTree, id: string): GadgetTree {
  if (tree.root.id === id) return tree;
  const root = cloneNode(tree.root);
  const parent = findParent(root, id);
  if (parent) {
    parent.children = parent.children.filter((c) => c.id !== id);
  }
  return { root, selectedId: tree.selectedId === id ? null : tree.selectedId };
}

function cloneNode(node: GadgetNode): GadgetNode {
  return { ...node, props: { ...node.props }, children: node.children.map(cloneNode) };
}

// ─── Layout model ───────────────────────────────────────────────────────────

export interface GadgetConstraints {
  minWidth?: number;
  minHeight?: number;
  /** flex grow along the container's main axis. */
  grow?: number;
}

/** Constraints derived from widget kind (sane Matisse-style defaults). */
export function constraintsFor(kind: WidgetKind): GadgetConstraints {
  switch (kind) {
    case 'button':
      return { minWidth: 80, minHeight: 32, grow: 0 };
    case 'input':
      return { minWidth: 160, minHeight: 32, grow: 1 };
    case 'label':
      return { minHeight: 20, grow: 0 };
    case 'image':
      return { minWidth: 64, minHeight: 64, grow: 0 };
    default:
      return { minWidth: 120, minHeight: 48, grow: 1 };
  }
}

// ─── Code generation (Phase 8.10) ───────────────────────────────────────────

const KIND_TAG: Record<WidgetKind, string> = {
  window: 'div',
  panel: 'div',
  row: 'div',
  column: 'div',
  card: 'div',
  list: 'ul',
  tabs: 'div',
  button: 'button',
  input: 'input',
  label: 'span',
  image: 'img',
  menu: 'div',
  dialog: 'div',
};

const KIND_CLASS: Record<WidgetKind, string> = {
  window: 'flex h-full w-full bg-[var(--color-background)] text-[var(--color-foreground)]',
  panel: 'min-h-0 min-w-0 overflow-hidden bg-[var(--color-panel)]',
  row: 'flex min-h-0 min-w-0 flex-row items-center gap-2',
  column: 'flex min-h-0 min-w-0 flex-col gap-2',
  card: 'border border-[var(--color-card-border)] bg-[var(--color-card)] p-4',
  list: 'flex flex-col gap-0.5 m-0 p-0 list-none',
  tabs: 'flex items-center gap-1 border-b border-[var(--color-border)]',
  button: 'bg-[var(--color-primary)] px-3.5 py-1.5 text-ui-base text-[var(--color-primary-foreground)]',
  input: 'border border-[var(--color-input-border)] bg-[var(--color-input)] px-3 py-1.5 text-ui-base text-[var(--color-foreground)]',
  label: 'text-ui-base text-[var(--color-foreground)]',
  image: 'block object-cover',
  menu: 'border border-[var(--color-popover-border)] bg-[var(--color-menu)] p-1 shadow-md',
  dialog: 'border border-[var(--color-popover-border)] bg-[var(--color-popover)] p-5 shadow-lg',
};

export interface GenerateOptions {
  /** Indent unit for pretty-printing. */
  indent?: string;
  /** Emit radius classes per the nesting hierarchy (default true). */
  applyRadiusHierarchy?: boolean;
}

/**
 * Generate React/JSX markup for the tree. Output uses only semantic token
 * classes (`var(--color-*)`) and `text-ui-*` sizes — it passes `auditTokens`
 * by construction, so builder output can never introduce ad-hoc values.
 */
export function generateJsx(tree: GadgetTree, opts: GenerateOptions = {}): string {
  const { indent = '  ', applyRadiusHierarchy = true } = opts;

  const emit = (node: GadgetNode, depth: number, parentRadius: RadiusStep | null): string => {
    const spec = widgetSpec(node.kind);
    const pad = indent.repeat(depth);

    // radius: controls step down from the nearest rounded parent; rounded
    // content containers walk the xl → lg → md → sm hierarchy; menu/dialog
    // shells use their fixed spec radii.
    let radiusClass = '';
    if (applyRadiusHierarchy) {
      if (node.kind === 'menu') radiusClass = menuRadius('shell');
      else if (node.kind === 'dialog') radiusClass = dialogRadius('shell');
      else if (node.kind === 'button' || node.kind === 'input') {
        radiusClass = controlRadius(parentRadius ?? 'rounded-xl');
      } else if (spec.container && spec.group !== 'layout') {
        radiusClass = parentRadius === null ? containerRadius(0) : containerRadius(radiusDepth(parentRadius) + 1);
      }
    }

    const classes = [KIND_CLASS[node.kind], radiusClass].filter(Boolean).join(' ');
    const tag = KIND_TAG[node.kind];
    const childRadius = radiusClass ? (radiusClass as RadiusStep) : parentRadius;

    if (node.kind === 'input') {
      const placeholder = node.text !== undefined ? ` placeholder="${esc(node.text)}"` : '';
      return `${pad}<${tag} className="${classes}"${placeholder} />`;
    }

    const ownText = node.text !== undefined ? esc(node.text) : null;
    const children = node.children
      .map((c) => emit(c, depth + 1, childRadius))
      .join('\n');
    const inner = [ownText, children].filter((x): x is string => Boolean(x)).join('\n');

    if (inner === '') {
      return `${pad}<${tag} className="${classes}" />`;
    }
    return `${pad}<${tag} className="${classes}">\n${inner}\n${pad}</${tag}>`;
  };

  return emit(tree.root, 0, null);
}

function radiusDepth(step: RadiusStep): number {
  const all: RadiusStep[] = ['rounded-xl', 'rounded-lg', 'rounded-md', 'rounded-sm'];
  const i = all.indexOf(step);
  return i === -1 ? 0 : i;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
