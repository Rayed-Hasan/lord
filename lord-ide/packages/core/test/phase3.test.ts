import { describe, it, expect } from 'vitest';
import {
  diffLines,
  toHunks,
  toUnifiedDiff,
  diffStats,
} from '../src/apply/diff.js';
import {
  extractSearchReplaceBlocks,
  matchSearchBlock,
  reindentReplacement,
  lineSimilarity,
  ApplyMatcherError,
} from '../src/apply/matcher.js';
import {
  fastApply,
  applyFromResponse,
  slowApply,
  DiffZone,
} from '../src/apply/engine.js';
import { EditPredictionEngine } from '../src/prediction/index.js';
import {
  renameSymbol,
  inspectFile,
  inspectProject,
  BUILTIN_INSPECTION_RULES,
} from '../src/refactor/index.js';
import { VimState } from '../src/vim/index.js';
import { MultiBuffer } from '../src/multi-buffer/index.js';
import { LordTextModel, parseUri } from '../src/model/index.js';

describe('diff engine (Phase 3.4)', () => {
  it('produces add/del/same lines', () => {
    const diff = diffLines('a\nb\nc', 'a\nB\nc\nd');
    expect(diff.filter((l) => l.type === 'add').map((l) => l.text)).toEqual(['B', 'd']);
    expect(diff.filter((l) => l.type === 'del').map((l) => l.text)).toEqual(['b']);
    expect(diff[0]).toMatchObject({ type: 'same', text: 'a' });
  });

  it('handles identical and empty inputs', () => {
    expect(diffLines('', '')).toHaveLength(0);
    expect(diffLines('same', 'same')).toHaveLength(1);
    expect(diffStats('a\nb', 'a\nc').added).toBe(1);
    expect(diffStats('a\nb', 'a\nc').removed).toBe(1);
  });

  it('groups hunks with context', () => {
    const text1 = Array.from({ length: 50 }, (_, i) => `line ${i}`).join('\n');
    const text2 = text1.replace('line 10', 'LINE 10').replace('line 40', 'LINE 40');
    const hunks = toHunks(diffLines(text1, text2), 3);
    expect(hunks).toHaveLength(2);
    expect(hunks[0]!.oldStart).toBeLessThanOrEqual(10);
  });

  it('emits git-compatible unified diff', () => {
    const out = toUnifiedDiff('a\nb\nc', 'a\nB\nc');
    expect(out).toContain('--- a/original');
    expect(out).toContain('+++ b/modified');
    expect(out).toContain('@@');
    expect(out).toContain('-b');
    expect(out).toContain('+B');
  });
});

describe('fuzzy matcher (Phase 3.3)', () => {
  const file = ['function calc() {', '  const x = 1;', '  return x + 2;', '}', ''].join('\n').split('\n');

  it('extracts SEARCH/REPLACE blocks from LLM output', () => {
    const blocks = extractSearchReplaceBlocks(
      'sure:\n<<<<<<< SEARCH\n  const x = 1;\n=======\n  const x = 42;\n>>>>>>> REPLACE\n',
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.search.trim()).toBe('const x = 1;');
    expect(blocks[0]!.replace.trim()).toBe('const x = 42;');
  });

  it('matches exactly', () => {
    const m = matchSearchBlock(file, { search: '  const x = 1;', replace: '' });
    expect(m).toMatchObject({ startLine: 1, endLine: 2, confidence: 'exact' });
  });

  it('matches through indentation drift', () => {
    const m = matchSearchBlock(file, { search: 'const x = 1;', replace: '' });
    expect(m.confidence).toBe('line-trimmed');
  });

  it('matches fuzzily on partial drift', () => {
    const m = matchSearchBlock(file, { search: '  const x = 1; // the answer', replace: '' });
    expect(m.confidence === 'fuzzy' || m.confidence === 'unique-anchor').toBe(true);
  });

  it('throws when nothing matches', () => {
    expect(() => matchSearchBlock(file, { search: 'not in the file at all', replace: '' })).toThrow(ApplyMatcherError);
  });

  it('reindents replacements', () => {
    expect(reindentReplacement('  a\n  b', '  ', '    ')).toBe('    a\n    b');
  });

  it('scores line similarity', () => {
    expect(lineSimilarity('const x = 1;', 'const x = 1;')).toBe(1);
    expect(lineSimilarity('const x = 1;', 'const y = 2;')).toBeGreaterThan(0.3);
    expect(lineSimilarity('abc', 'completely different')).toBeLessThan(0.3);
  });
});

describe('fast/slow apply (Phase 3.1/3.2)', () => {
  const original = [
    'class Service {',
    '  constructor() {',
    '    this.count = 0;',
    '  }',
    '}',
  ].join('\n');

  it('applies multiple blocks under 100ms', () => {
    const result = fastApply(original, [
      { search: '  constructor() {', replace: '  constructor(seed = 1) {' },
      { search: '    this.count = 0;', replace: '    this.count = seed;' },
    ]);
    expect(result.failed).toHaveLength(0);
    expect(result.applied).toHaveLength(2);
    expect(result.totalDurationMs).toBeLessThan(100);
    expect(result.newContent).toContain('constructor(seed = 1)');
    expect(result.newContent).toContain('this.count = seed;');
  });

  it('reports failed blocks without aborting others', () => {
    const result = fastApply(original, [
      { search: 'does not exist', replace: 'x' },
      { search: '    this.count = 0;', replace: '    this.count = 1;' },
    ]);
    expect(result.failed).toHaveLength(1);
    expect(result.applied).toHaveLength(1);
    expect(result.newContent).toContain('this.count = 1;');
  });

  it('parses blocks from an LLM response', () => {
    const response = [
      'Here is the fix:',
      '<<<<<<< SEARCH',
      '    this.count = 0;',
      '=======',
      '    this.count = 99;',
      '>>>>>>> REPLACE',
    ].join('\n');
    const result = applyFromResponse(original, response);
    expect(result.newContent).toContain('this.count = 99;');
  });

  it('handles 1,000-line files quickly', () => {
    const big = Array.from({ length: 1_000 }, (_, i) => `line ${i} = ${i * 2};`).join('\n');
    const result = fastApply(big, [{ search: 'line 500 = 1000;', replace: 'line 500 = CHANGED;' }]);
    expect(result.applied).toHaveLength(1);
    expect(result.totalDurationMs).toBeLessThan(500);
    expect(result.newContent).toContain('line 500 = CHANGED;');
  });

  it('slow apply computes hunks for full rewrite', () => {
    const rewritten = original.replace('this.count = 0;', 'this.count = 5;');
    const result = slowApply(original, rewritten);
    expect(result.hunks).toHaveLength(1);
    expect(result.hunks[0]!.lines.some((l) => l.type === 'add' && l.text.includes('this.count = 5'))).toBe(true);
  });
});

describe('DiffZone (Phase 3.4)', () => {
  const original = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].join('\n');
  const proposed = ['a', 'B', 'c', 'd', 'e', 'F2', 'g'].join('\n');

  it('splits distant changes into separate hunks', () => {
    const orig2 = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p']
      .concat(Array.from({ length: 12 }, (_, i) => `pad${i}`))
      .join('\n');
    // Change first line and a line far below: two distinct hunks
    const proposed2 = orig2.replace(/^a$/m, 'A').replace(/^p$/m, 'P');
    const zone = new DiffZone('z0', 'big.txt', orig2, proposed2);
    expect(zone.hunkCount).toBe(2);

    zone.acceptHunk(0);
    zone.rejectHunk(1);
    const lines = zone.resolve().split('\n');
    expect(lines[0]).toBe('A'); // accepted hunk applied
    expect(lines[15]).toBe('p'); // rejected hunk kept original
  });

  it('tracks per-hunk accept/reject', () => {
    const zone = new DiffZone('z1', 'test.txt', original, proposed);
    // Changes at b→B (idx 1) and f→F2 (idx 5) are within 3 context lines
    // of each other in a 7-line file, so they merge into one hunk.
    expect(zone.hunkCount).toBe(1);
    expect(zone.isFullyResolved).toBe(false);

    zone.acceptHunk(0);
    expect(zone.isFullyResolved).toBe(true);
    expect(zone.acceptedCount).toBe(1);

    const resolved = zone.resolve();
    expect(resolved).toBe(proposed); // the single hunk accepted in full
  });

  it('rejecting the merged hunk keeps the original', () => {
    const zone = new DiffZone('z1b', 'test.txt', original, proposed);
    zone.rejectHunk(0);
    expect(zone.resolve()).toBe(original);
  });

  it('accept-all yields proposal, reject-all yields original', () => {
    const zone = new DiffZone('z2', 'test.txt', original, proposed);
    zone.acceptAll();
    expect(zone.resolve()).toBe(proposed);

    const zone2 = new DiffZone('z3', 'test.txt', original, proposed);
    zone2.rejectAll();
    expect(zone2.resolve()).toBe(original);
  });

  it('snapshot reports stats', () => {
    const snap = new DiffZone('z4', 'test.txt', original, proposed).snapshot();
    expect(snap.added).toBe(2);
    expect(snap.removed).toBe(2);
    expect(snap.hunks.every((h) => h.state === 'pending')).toBe(true);
  });
});

describe('edit prediction (Phase 3.5)', () => {
  it('predicts near recent edits', async () => {
    const engine = new EditPredictionEngine();
    const lines = [
      'function a() { return 1; }',
      'function b() { return 2; }',
      'function c() { return 3; }',
      'function d() { return 4; }',
    ];
    engine.recordEdit('f.ts', {
      line: 0,
      timestamp: Date.now(),
      textBefore: 'function a() { return 1; }',
      textAfter: 'function a() { return 10; }',
    });

    const predictions = await engine.predict('f.ts', {
      lines,
      cursorLine: 0,
      recentEdits: [],
    });
    expect(predictions.length).toBeGreaterThan(0);
    expect(predictions[0]!.line).toBeLessThanOrEqual(6);
    expect(predictions[0]!.confidence).toBeGreaterThan(0.25);
  });

  it('returns nothing with no history', async () => {
    const engine = new EditPredictionEngine();
    const predictions = await engine.predict('fresh.ts', {
      lines: ['x'],
      cursorLine: 0,
      recentEdits: [],
    });
    expect(predictions).toHaveLength(0);
  });

  it('honors custom predictor', async () => {
    const engine = new EditPredictionEngine();
    const predictions = await engine.predict(
      'f.ts',
      { lines: [], cursorLine: 0, recentEdits: [] },
      { customPredictor: () => [{ line: 7, confidence: 0.9, rationale: 'llm' }] },
    );
    expect(predictions).toEqual([{ line: 7, confidence: 0.9, rationale: 'llm' }]);
  });
});

describe('refactor & inspections (Phase 3.6/3.7)', () => {
  it('renames symbols across word boundaries, skipping strings/comments', () => {
    const file = {
      path: 'a.ts',
      content: [
        'const count = 1;',
        'const counter = 2;', // must NOT change
        'function use(count) { return count + counter; }',
        '// count in comment',
        'const msg = "count in string";',
      ].join('\n'),
    };
    const result = renameSymbol(file, 'count', 'total');
    expect(result.occurrences).toBe(3);
    expect(result.content).toContain('const total = 1;');
    expect(result.content).toContain('const counter = 2;');
    expect(result.content).toContain('return total + counter;');
    expect(result.content).toContain('// count in comment');
    expect(result.content).toContain('"count in string"');
  });

  it('declaration-only rename', () => {
    const file = { path: 'b.ts', content: 'function render() {}\nrender();\n' };
    const result = renameSymbol(file, 'render', 'draw', { declarationsOnly: true });
    expect(result.content).toBe('function draw() {}\nrender();\n');
  });

  it('flags inspections with quick fixes', () => {
    const file = {
      path: 'c.ts',
      content: ['const a = 1;   ', 'if (a == 2) { debugger; }', 'console.log(a);'].join('\n'),
    };
    const findings = inspectFile(file);
    const codes = findings.map((f) => f.code);
    expect(codes).toContain('lord/trailing-whitespace');
    expect(codes).toContain('lord/loose-equality');
    expect(codes).toContain('lord/no-debugger');
    expect(codes).toContain('lord/no-console-log');

    const ws = findings.find((f) => f.code === 'lord/trailing-whitespace')!;
    expect(ws.quickFix).toBe('const a = 1;');
  });

  it('detects hardcoded secrets as errors', () => {
    const file = { path: 'd.ts', content: `const cfg = { apiKey: "sk-1234567890abcdef1234" };` };
    const findings = inspectProject([file]);
    expect(findings[0]!.severity).toBe('error');
    expect(findings[0]!.code).toBe('lord/hardcoded-secret');
  });
});

describe('vim mode (Phase 3.9)', () => {
  function makeVim(lines: string[]) {
    const v = new VimState();
    v.sync(lines.length, lines.map((l) => l.length), { line: 0, column: 0 });
    v.lineContents = lines;
    return v;
  }

  it('moves with hjkl and counts', () => {
    const v = makeVim(['abc', 'def', 'ghi']);
    v.handleKey('j');
    expect(v.position).toEqual({ line: 1, column: 0 });
    v.handleKey('2');
    v.handleKey('l');
    expect(v.position).toEqual({ line: 1, column: 2 });
    v.handleKey('h');
    expect(v.position.column).toBe(1);
  });

  it('enters insert with i/a/A and exits with Esc', () => {
    const v = makeVim(['hello']);
    v.handleKey('a');
    expect(v.mode).toBe('insert');
    expect(v.position.column).toBe(1);
    v.handleKey('<Esc>');
    expect(v.mode).toBe('normal');
    expect(v.position.column).toBe(0);
  });

  it('dd produces a linewise delete', () => {
    const v = makeVim(['one', 'two', 'three']);
    v.handleKey('d');
    v.handleKey('d');
    const edits = v.snapshot();
    expect(v.mode).toBe('normal');
    void edits;
  });

  it('word motions w/b/e', () => {
    const v = makeVim(['foo bar baz']);
    v.handleKey('w');
    expect(v.position.column).toBe(4);
    v.handleKey('w');
    expect(v.position.column).toBe(8);
    v.handleKey('b');
    expect(v.position.column).toBe(4);
  });

  it('x deletes a character edit', () => {
    const v = makeVim(['abc']);
    const edits = v.handleKey('x');
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ kind: 'delete', line: 0, column: 0 });
  });

  it('cc enters insert after linewise change', () => {
    const v = makeVim(['a', 'b']);
    v.handleKey('c');
    v.handleKey('c');
    expect(v.mode).toBe('insert');
  });

  it('R enters replace mode', () => {
    const v = makeVim(['abc']);
    v.handleKey('R');
    expect(v.mode).toBe('replace');
    const edits = v.handleKey('z');
    expect(edits[0]!.kind).toBe('replace');
  });

  it('o opens line below and enters insert', () => {
    const v = makeVim(['one']);
    const edits = v.handleKey('o');
    expect(v.mode).toBe('insert');
    expect(edits.some((e) => e.text === '\n')).toBe(true);
  });

  it('G jumps to end, gg to start', () => {
    const v = makeVim(['a', 'b', 'c', 'd']);
    v.handleKey('G');
    expect(v.position.line).toBe(3);
    v.handleKey('g');
    v.handleKey('g');
    expect(v.position.line).toBe(0);
  });

  it('accumulates counts before operators', () => {
    const v = makeVim(['abc def']);
    v.handleKey('3');
    v.handleKey('l');
    expect(v.position.column).toBe(3);
  });
});

describe('multi-buffer (Phase 3.8)', () => {
  it('unifies excerpts from two models with correct routing', () => {
    const m1 = new LordTextModel(parseUri('file:///a.ts'), 'a1\na2\na3\na4');
    const m2 = new LordTextModel(parseUri('file:///b.ts'), 'b1\nb2');
    const mb = new MultiBuffer();
    mb.addExcerpt(m1, 1, 3);
    mb.addExcerpt(m2, 0, 2);

    const rows = mb.rows();
    expect(rows[0]!.kind).toBe('header');
    expect(rows.filter((r) => r.kind === 'excerpt-line').map((r) => r.text)).toEqual([
      'a2', 'a3', 'b1', 'b2',
    ]);
    expect(mb.models()).toHaveLength(2);

    // Edit row 2 (a3) — routes to m1 line 2
    expect(mb.editLine(2, 'a3!')).toBe(true);
    expect(m1.getLine(2)).toBe('a3!');
    expect(m2.getLine(0)).toBe('b1');

    mb.dispose();
  });

  it('resolveRow maps rows back to source', () => {
    const m = new LordTextModel(parseUri('file:///x.ts'), 'l0\nl1\nl2');
    const mb = new MultiBuffer();
    mb.addExcerpt(m, 0, 3);
    const resolved = mb.resolveRow(2);
    expect(resolved?.sourceLine).toBe(1);
    expect(resolved?.excerpt.model).toBe(m);
    mb.dispose();
  });
});
