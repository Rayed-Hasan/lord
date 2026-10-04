// LORD IDE — Diff Engine (Phase 3.4)
// Line-diff + hunks powering the DiffZone renderer and the Apply engines.
// Myers-style LCS on lines with a common prefix/suffix fast path — fast
// enough for interactive streaming diffs on multi-thousand-line files.

export interface DiffLine {
  type: 'same' | 'add' | 'del';
  /** Line number in the old file (1-based, only for same/del). */
  oldLine?: number;
  /** Line number in the new file (1-based, only for same/add). */
  newLine?: number;
  text: string;
}

export interface DiffHunk {
  /** 0-based, inclusive — first changed line in the old file. */
  oldStart: number;
  /** Number of old lines involved (deleted context-free). */
  oldLines: number;
  /** 0-based, inclusive — first changed line in the new file. */
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

/** Compute a line diff of `oldText` → `newText`. */
export function diffLines(oldText: string, newText: string): DiffLine[] {
  const oldArr = oldText.length === 0 ? [] : oldText.split('\n');
  const newArr = newText.length === 0 ? [] : newText.split('\n');

  // Fast path: identical content
  if (oldText === newText) {
    return oldArr.map((text, i) => ({ type: 'same' as const, oldLine: i + 1, newLine: i + 1, text }));
  }

  // Trim common prefix/suffix so the LCS runs on the small middle
  let prefix = 0;
  while (prefix < oldArr.length && prefix < newArr.length && oldArr[prefix] === newArr[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < oldArr.length - prefix &&
    suffix < newArr.length - prefix &&
    oldArr[oldArr.length - 1 - suffix] === newArr[newArr.length - 1 - suffix]
  ) {
    suffix++;
  }

  const midOld = oldArr.slice(prefix, oldArr.length - suffix);
  const midNew = newArr.slice(prefix, newArr.length - suffix);

  const lcs = lcsMatrix(midOld, midNew);
  const midResult = walkLcs(midOld, midNew, lcs);

  const result: DiffLine[] = [];
  for (let i = 0; i < prefix; i++) {
    result.push({ type: 'same', oldLine: i + 1, newLine: i + 1, text: oldArr[i]! });
  }
  for (const entry of midResult) {
    result.push(
      entry.type === 'same'
        ? { type: 'same', oldLine: (entry.old ?? 0) + prefix + 1, newLine: (entry.new ?? 0) + prefix + 1, text: entry.text }
        : entry,
    );
  }
  for (let i = 0; i < suffix; i++) {
    const o = oldArr.length - suffix + i;
    const n = newArr.length - suffix + i;
    result.push({ type: 'same', oldLine: o + 1, newLine: n + 1, text: oldArr[o]! });
  }
  return result;
}

function lcsMatrix(a: string[], b: string[]): Uint32Array {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = new Uint32Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i * cols + j] =
        a[i] === b[j]
          ? dp[(i + 1) * cols + j + 1]! + 1
          : Math.max(dp[(i + 1) * cols + j]!, dp[i * cols + j + 1]!);
    }
  }
  return dp;
}

interface WalkEntry {
  type: 'same' | 'add' | 'del';
  old?: number;
  new?: number;
  text: string;
}

function walkLcs(a: string[], b: string[], dp: Uint32Array): WalkEntry[] {
  const cols = b.length + 1;
  const out: WalkEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', old: i, new: j, text: a[i]! });
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j]! >= dp[i * cols + j + 1]!) {
      out.push({ type: 'del', old: i, text: a[i]! });
      i++;
    } else {
      out.push({ type: 'add', new: j, text: b[j]! });
      j++;
    }
  }
  while (i < a.length) {
    out.push({ type: 'del', old: i, text: a[i]! });
    i++;
  }
  while (j < b.length) {
    out.push({ type: 'add', new: j, text: b[j]! });
    j++;
  }
  return out;
}

/** Group a line diff into contiguous hunks with `context` lines around them. */
export function toHunks(diff: DiffLine[], context = 3): DiffHunk[] {
  const changedIdx = diff.map((l, i) => (l.type !== 'same' ? i : -1)).filter((i) => i >= 0);
  if (changedIdx.length === 0) return [];

  // Merge change indices into ranges with context
  const ranges: Array<[number, number]> = [];
  for (const idx of changedIdx) {
    const start = Math.max(0, idx - context);
    const end = Math.min(diff.length - 1, idx + context);
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1] + 1) last[1] = end;
    else ranges.push([start, end]);
  }

  return ranges.map(([start, end]) => {
    const slice = diff.slice(start, end + 1);
    const firstOld = slice.find((l) => l.type === 'same' || l.type === 'del');
    const firstNew = slice.find((l) => l.type === 'same' || l.type === 'add');
    return {
      oldStart: (firstOld?.oldLine ?? 1) - 1,
      oldLines: slice.filter((l) => l.type === 'del').length,
      newStart: (firstNew?.newLine ?? 1) - 1,
      newLines: slice.filter((l) => l.type === 'add').length,
      lines: slice,
    };
  });
}

/** Unified-diff-style text (git-compatible formatting). */
export function toUnifiedDiff(
  oldText: string,
  newText: string,
  header = { oldFile: 'a/original', newFile: 'b/modified' },
): string {
  const diff = diffLines(oldText, newText);
  const hunks = toHunks(diff, 3);
  if (hunks.length === 0) return '';

  const out: string[] = [`--- ${header.oldFile}`, `+++ ${header.newFile}`];
  for (const hunk of hunks) {
    out.push(`@@ -${hunk.oldStart + 1},${hunk.oldLines} +${hunk.newStart + 1},${hunk.newLines} @@`);
    for (const line of hunk.lines) {
      out.push((line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' ') + line.text);
    }
  }
  return out.join('\n') + '\n';
}

/** Count of added/removed lines — used by the SCM gutter and status bar. */
export function diffStats(oldText: string, newText: string): { added: number; removed: number } {
  const diff = diffLines(oldText, newText);
  return {
    added: diff.filter((l) => l.type === 'add').length,
    removed: diff.filter((l) => l.type === 'del').length,
  };
}
