// LORD IDE — Keyboard-First Navigation (Phase 8.8)
// Every primary workflow is reachable without a mouse: a command registry
// with chord bindings, sequence matching, a which-key hint panel, and a
// command-palette search. Zed which_key/command_palette + ZCode
// keyboard-driven rules inspired.

export interface Command {
  id: string;
  title: string;
  /** Chord sequence, e.g. `['g', 'f']` or a single chord `['mod+k']`. */
  keys: string[];
  group: 'file' | 'edit' | 'view' | 'nav' | 'git' | 'agent' | 'terminal' | 'help';
  /** Optional detail shown in the palette. */
  detail?: string;
  when?: string;
}

/** Normalize a chord string: `Mod+Shift+P` → canonical lowercase tokens. */
export function normalizeChord(chord: string): string {
  const parts = chord
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const mods = new Set<string>();
  const keys: string[] = [];
  for (const p of parts) {
    if (p === 'mod' || p === 'ctrl' || p === 'control' || p === 'cmd' || p === 'meta' || p === 'alt' || p === 'shift') {
      mods.add(p === 'control' ? 'ctrl' : p === 'cmd' || p === 'meta' ? 'mod' : p);
    } else {
      keys.push(p);
    }
  }
  const order = ['mod', 'ctrl', 'alt', 'shift'];
  const modPart = order.filter((m) => mods.has(m));
  return [...modPart, ...keys].join('+');
}

/** Canonical display form: `mod+shift+p` → `Ctrl+Shift+P` / `⌘⇧P`. */
export function formatChord(chord: string, platform: 'mac' | 'other' = 'other'): string {
  const norm = normalizeChord(chord);
  const parts = norm.split('+');
  const key = parts.pop() ?? '';
  const symbols: Record<string, string> =
    platform === 'mac'
      ? { mod: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧' }
      : { mod: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' };
  const mods = parts.map((m) => symbols[m] ?? m);
  const keyLabel = key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1);
  return platform === 'mac' ? [...mods, keyLabel].join('') : [...mods, keyLabel].join('+');
}

/**
 * Registry of keyboard commands. Commands with multi-key sequences
 * (`['g','f']`) only fire when no chord is mid-sequence.
 */
export class KeyboardRegistry {
  private commands = new Map<string, Command>();
  private sequence: string[] = [];
  private sequenceTimeout: ReturnType<typeof setTimeout> | null = null;

  register(command: Command): void {
    this.commands.set(command.id, { ...command, keys: command.keys.map(normalizeChord) });
  }

  registerAll(commands: Command[]): void {
    for (const c of commands) this.register(c);
  }

  get(id: string): Command | undefined {
    return this.commands.get(id);
  }

  all(): Command[] {
    return [...this.commands.values()];
  }

  /**
   * Feed a key chord. Returns the command that fired, `'pending'` while a
   * multi-key sequence is in progress, or null when nothing matched.
   * `timeoutMs` resets partial sequences (default 1200ms).
   */
  feed(chord: string, timeoutMs = 1200): Command | 'pending' | null {
    const norm = normalizeChord(chord);
    this.sequence.push(norm);

    const matches = this.all().filter((c) => this.sequenceMatches(c.keys, this.sequence));
    if (matches.length === 0) {
      this.resetSequence();
      return null;
    }
    const exact = matches.find((c) => c.keys.length === this.sequence.length);
    if (exact) {
      this.resetSequence();
      return exact;
    }
    // more keys needed — keep the sequence alive
    if (this.sequenceTimeout) clearTimeout(this.sequenceTimeout);
    this.sequenceTimeout = setTimeout(() => this.resetSequence(), timeoutMs);
    return 'pending';
  }

  resetSequence(): void {
    this.sequence = [];
    if (this.sequenceTimeout) {
      clearTimeout(this.sequenceTimeout);
      this.sequenceTimeout = null;
    }
  }

  private sequenceMatches(keys: string[], entered: string[]): boolean {
    if (entered.length > keys.length) return false;
    return entered.every((k, i) => keys[i] === k);
  }

  /**
   * Which-key style hints: commands whose sequence starts with what has
   * been typed so far, with the next key highlighted.
   */
  hintsForPrefix(): Array<{ nextKey: string; command: Command }> {
    const seen = new Map<string, Command>();
    for (const c of this.all()) {
      const next = c.keys[this.sequence.length];
      if (next === undefined) continue;
      if (!c.keys.slice(0, this.sequence.length).every((k, i) => this.sequence[i] === k)) continue;
      if (!seen.has(next)) seen.set(next, c);
    }
    return [...seen.entries()].map(([nextKey, command]) => ({ nextKey, command }));
  }
}

/** Fuzzy subsequence score for palette search: higher is better, -1 = no match. */
export function fuzzyScore(query: string, text: string): number {
  if (!query) return 0;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const idx = t.indexOf(q);
  if (idx >= 0) return 1000 - idx * 2 - (t.length - q.length);
  let qi = 0;
  let score = 0;
  let lastHit = -1;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      score += lastHit === ti - 1 ? 5 : 1;
      lastHit = ti;
      qi++;
    }
  }
  return qi === q.length ? score : -1;
}

/** Search the registry for the command palette. */
export function searchCommands(commands: Command[], query: string): Command[] {
  if (!query.trim()) return [...commands];
  return commands
    .map((c) => ({ c, s: Math.max(fuzzyScore(query, c.title), fuzzyScore(query, c.id)) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);
}

/**
 * The default LORD command set — a full coding workflow (open, edit, git,
 * terminal, agent, views) operable with the keyboard alone.
 */
export const DEFAULT_COMMANDS: Command[] = [
  { id: 'palette.show', title: 'Show Command Palette', keys: ['mod+shift+p'], group: 'nav', detail: 'Fuzzy-find every command' },
  { id: 'file.open', title: 'Open File…', keys: ['g', 'f'], group: 'file' },
  { id: 'file.quickOpen', title: 'Quick Open File', keys: ['mod+p'], group: 'file' },
  { id: 'file.save', title: 'Save File', keys: ['mod+s'], group: 'file' },
  { id: 'file.new', title: 'New File', keys: ['mod+n'], group: 'file' },
  { id: 'edit.commandK', title: 'Quick Edit (Cmd+K)', keys: ['mod+k'], group: 'edit', detail: 'Inline DiffZone edit' },
  { id: 'edit.find', title: 'Find in File', keys: ['mod+f'], group: 'edit' },
  { id: 'edit.replace', title: 'Replace in File', keys: ['mod+h'], group: 'edit' },
  { id: 'edit.rename', title: 'Rename Symbol', keys: ['f2'], group: 'edit' },
  { id: 'view.toggleSidebar', title: 'Toggle Sidebar', keys: ['mod+b'], group: 'view' },
  { id: 'view.toggleTerminal', title: 'Toggle Terminal', keys: ['mod+`'], group: 'terminal' },
  { id: 'view.toggleAgent', title: 'Toggle Agent Pane', keys: ['mod+shift+a'], group: 'agent' },
  { id: 'view.theme', title: 'Switch Theme', keys: ['g', 't'], group: 'view' },
  { id: 'git.panel', title: 'Open Source Control', keys: ['g', 'c'], group: 'git' },
  { id: 'git.commit', title: 'Commit Changes', keys: ['mod+enter'], group: 'git' },
  { id: 'git.branch', title: 'Create Branch…', keys: ['g', 'b'], group: 'git' },
  { id: 'agent.newTask', title: 'New Agent Task', keys: ['mod+shift+n'], group: 'agent' },
  { id: 'agent.plan', title: 'Enter Plan Mode', keys: ['g', 'p'], group: 'agent' },
  { id: 'terminal.focus', title: 'Focus Terminal', keys: ['g', '`'], group: 'terminal' },
  { id: 'help.shortcuts', title: 'Keyboard Shortcuts', keys: ['g', '?'], group: 'help' },
];

/** Which-key hint rows for the current sequence prefix (default registry). */
export function defaultRegistry(): KeyboardRegistry {
  const registry = new KeyboardRegistry();
  registry.registerAll(DEFAULT_COMMANDS);
  return registry;
}
