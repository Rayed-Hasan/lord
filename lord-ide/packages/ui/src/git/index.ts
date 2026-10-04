// LORD IDE — Git UI v2 (Phase 6.8)
// Visual branch graph, interactive rebase planning, and merge conflict
// resolution models. Pure logic — the editor renders rows/edges; the host
// supplies real git output. Zed git_ui + Void SCM inspired.

export interface GitCommit {
  hash: string;
  parents: string[];
  subject: string;
  author: string;
  date: string;
  /** Branch/tag names pointing at this commit ('HEAD -> main' → 'main'). */
  refs: string[];
}

/**
 * Parse `git log --pretty=format:%h|%p|%d|%an|%ad|%s` output
 * (refs are semicolon-separated, '-' when none).
 */
export function parseGitLog(text: string): GitCommit[] {
  const commits: GitCommit[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('|');
    if (parts.length < 6) continue;
    const refPart = parts[2]!.trim();
    const refs = refPart === '-' || refPart === ''
      ? []
      : refPart
          .replace(/^\(/, '')
          .replace(/\)$/, '')
          .split(';')
          .map((r) => r.replace(/^HEAD\s*->\s*/, '').trim())
          .filter((r) => r.length > 0);
    commits.push({
      hash: parts[0]!,
      parents: parts[1]!.trim() === '' ? [] : parts[1]!.trim().split(/\s+/),
      subject: parts.slice(5).join('|'),
      author: parts[3]!,
      date: parts[4]!,
      refs,
    });
  }
  return commits;
}

export interface GraphEdge {
  /** Lane of this commit's row. */
  from: number;
  /** Lane the edge continues into on the next row. */
  to: number;
}

export interface GraphRow {
  commit: GitCommit;
  lane: number;
  /** Number of active lanes at this row (for renderer width). */
  laneCount: number;
  edges: GraphEdge[];
  isMerge: boolean;
}

/**
 * Assign lanes for a branch graph. `frontier[i]` is the hash expected next in
 * lane i. Merge parents that already live in the frontier link across lanes;
 * new parents allocate lanes. Deterministic and allocation-minimal.
 */
export function computeGraphLayout(commits: GitCommit[]): GraphRow[] {
  const frontier: Array<string | undefined> = [];
  const rows: GraphRow[] = [];

  const allocLane = (hash: string, edges: GraphEdge[], from: number): void => {
    const existing = frontier.indexOf(hash);
    if (existing >= 0) {
      edges.push({ from, to: existing });
      return;
    }
    let lane = frontier.indexOf(undefined);
    if (lane === -1) {
      lane = frontier.length;
      frontier.push(undefined);
    }
    frontier[lane] = hash;
    edges.push({ from, to: lane });
  };

  for (const commit of commits) {
    const edges: GraphEdge[] = [];
    let lane = frontier.indexOf(commit.hash);
    if (lane === -1) {
      lane = frontier.indexOf(undefined);
      if (lane === -1) {
        lane = frontier.length;
        frontier.push(undefined);
      }
    }

    // Parents: first parent inherits this lane; extra parents allocate/claim.
    const [first, ...rest] = commit.parents;
    if (first !== undefined) {
      const existing = frontier.findIndex((h, i) => h === first && i !== lane);
      if (existing >= 0) {
        // Parent is already awaited in another lane — link across and free ours.
        edges.push({ from: lane, to: existing });
        frontier[lane] = undefined;
      } else {
        frontier[lane] = first;
        edges.push({ from: lane, to: lane });
      }
    } else {
      frontier[lane] = undefined;
    }
    for (const parent of rest) {
      allocLane(parent, edges, lane);
    }

    rows.push({
      commit,
      lane,
      laneCount: frontier.length,
      edges,
      isMerge: commit.parents.length > 1,
    });

    // Compact trailing empty lanes.
    while (frontier.length > 0 && frontier[frontier.length - 1] === undefined) frontier.pop();
  }
  return rows;
}

// ─── Interactive rebase planning ─────────────────────────────────────────────

export type RebaseAction = 'pick' | 'reword' | 'edit' | 'squash' | 'fixup' | 'drop';

export interface RebaseTodoEntry {
  action: RebaseAction;
  hash: string;
  subject: string;
}

export interface RebasePlan {
  onto: string;
  todo: RebaseTodoEntry[];
  dropped: number;
  squashed: number;
}

/**
 * Plan an interactive rebase of `commits` (oldest → newest as produced by
 * `git log --reverse`) onto a base. Actions per hash override the default
 * `pick`.
 */
export function planInteractiveRebase(
  commits: GitCommit[],
  onto: string,
  actions: Record<string, RebaseAction> = {},
): RebasePlan {
  const known = new Set(commits.map((c) => c.hash));
  for (const hash of Object.keys(actions)) {
    if (!known.has(hash)) {
      throw new Error(`Rebase action references unknown commit: ${hash}`);
    }
  }
  const todo: RebaseTodoEntry[] = [];
  let dropped = 0;
  let squashed = 0;
  for (const commit of commits) {
    const action = actions[commit.hash] ?? 'pick';
    if (action === 'drop') {
      dropped++;
      continue;
    }
    if (action === 'squash' || action === 'fixup') squashed++;
    todo.push({ action, hash: commit.hash, subject: commit.subject });
  }
  return { onto, todo, dropped, squashed };
}

/** Render the plan as `git rebase -i` todo file content. */
export function rebaseTodoToText(plan: RebasePlan): string {
  const lines = plan.todo.map((t) => `${t.action} ${t.hash} ${t.subject}`);
  return lines.join('\n') + (lines.length > 0 ? '\n' : '');
}

// ─── Merge conflict resolution ───────────────────────────────────────────────

export interface ConflictTextSegment {
  kind: 'text';
  text: string;
}

export interface ConflictHunkSegment {
  kind: 'conflict';
  ours: string;
  theirs: string;
  /** diff3 common ancestor when present. */
  base?: string;
}

export type ConflictSegment = ConflictTextSegment | ConflictHunkSegment;

export interface ConflictFile {
  path: string;
  segments: ConflictSegment[];
  conflictCount: number;
}

/**
 * Parse a file with merge conflict markers (`<<<<<<<` / `=======` /
 * `>>>>>>>`, optional `|||||||` diff3 base). Non-conflict text is preserved
 * verbatim for faithful reconstruction.
 */
export function parseConflictMarkers(text: string, path = 'conflicted'): ConflictFile {
  const segments: ConflictSegment[] = [];
  const lines = text.split('\n');
  let buffer: string[] = [];
  let conflictCount = 0;

  const flushText = (): void => {
    if (buffer.length > 0) {
      segments.push({ kind: 'text', text: buffer.join('\n') + (buffer.length > 0 ? '\n' : '') });
      buffer = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^<{7} /.test(line)) {
      flushText();
      const ours: string[] = [];
      const base: string[] = [];
      const theirs: string[] = [];
      let mode: 'ours' | 'base' | 'theirs' = 'ours';
      i++;
      for (; i < lines.length; i++) {
        const l = lines[i]!;
        if (/^\|{7}$/.test(l)) {
          mode = 'base';
          continue;
        }
        if (/^={7}$/.test(l)) {
          mode = 'theirs';
          continue;
        }
        if (/^>{7} /.test(l)) break;
        (mode === 'ours' ? ours : mode === 'base' ? base : theirs).push(l);
      }
      conflictCount++;
      segments.push({
        kind: 'conflict',
        ours: ours.join('\n') + (ours.length > 0 ? '\n' : ''),
        theirs: theirs.join('\n') + (theirs.length > 0 ? '\n' : ''),
        ...(base.length > 0 ? { base: base.join('\n') + (base.length > 0 ? '\n' : '') } : {}),
      });
      continue;
    }
    buffer.push(line);
  }
  flushText();
  return { path, segments, conflictCount };
}

export type ConflictResolution = 'ours' | 'theirs' | 'union';

/**
 * Produce merged file text. `strategy` is either global or a per-hunk
 * callback `(hunk, index) => resolution`.
 */
export function resolveConflicts(
  file: ConflictFile,
  strategy: ConflictResolution | ((hunk: ConflictHunkSegment, index: number) => ConflictResolution),
): string {
  let hunkIndex = 0;
  const out: string[] = [];
  for (const segment of file.segments) {
    if (segment.kind === 'text') {
      out.push(segment.text);
      continue;
    }
    const resolution = typeof strategy === 'function' ? strategy(segment, hunkIndex) : strategy;
    hunkIndex++;
    out.push(
      resolution === 'ours'
        ? segment.ours
        : resolution === 'theirs'
          ? segment.theirs
          : segment.ours + segment.theirs,
    );
  }
  return out.join('');
}

/** Quick check used by the SCM view to badge conflicted files. */
export function hasConflictMarkers(text: string): boolean {
  return /^<{7} /m.test(text) && /^>{7} /m.test(text);
}
