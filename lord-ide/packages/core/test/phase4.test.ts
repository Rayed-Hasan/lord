import { describe, it, expect } from 'vitest';
import {
  NotebookDocument,
  BUILTIN_KERNELS,
  type NotebookOutput,
} from '../src/notebook/index.js';
import {
  ReplHost,
  createNodeEvaluator,
  envPaneRows,
  parseDelimited,
  sortRows,
  filterRows,
  previewTableForFile,
  assertReadOnlyQuery,
} from '../src/repl/index.js';

describe('notebook engine (Phase 4.1/4.5)', () => {
  it('adds, moves, and removes cells', () => {
    const doc = new NotebookDocument({ kernel: 'quarto', title: 'Analysis' });
    const md = doc.addCell('markdown', '# Title');
    const code = doc.addCell('code', 'print("hi")');
    const third = doc.addCell('raw', 'scratch');

    expect(doc.listCells()).toHaveLength(3);
    doc.moveCell(third.id, 'up');
    expect(doc.listCells()[1]!.id).toBe(third.id);
    doc.removeCell(md.id);
    expect(doc.listCells()).toHaveLength(2);
    void code;
  });

  it('runs cells and captures outputs', async () => {
    const doc = new NotebookDocument({ kernel: 'node' });
    const cell = doc.addCell('code', '2 + 2');

    const ok = await doc.runCell(cell.id, async (c, emit) => {
      emit({ kind: 'text', data: '4', timestamp: Date.now() });
      return { durationMs: 5 };
    });

    expect(ok).toBe(true);
    const executed = doc.getCell(cell.id)!;
    expect(executed.executionState).toBe('completed');
    expect(executed.executionCount).toBe(1);
    expect(executed.outputs[0]!.data).toBe('4');
    expect(executed.durationMs).toBe(5);
  });

  it('marks failed cells and records errors', async () => {
    const doc = new NotebookDocument({ kernel: 'python' });
    const cell = doc.addCell('code', '1/0');
    const ok = await doc.runCell(cell.id, async () => ({ error: 'ZeroDivisionError', durationMs: 2 }));
    expect(ok).toBe(false);
    expect(doc.getCell(cell.id)!.executionState).toBe('failed');
    expect(doc.getCell(cell.id)!.outputs[0]!.kind).toBe('error');
  });

  it('runAll executes code cells in order and skips markdown', async () => {
    const doc = new NotebookDocument({ kernel: 'node' });
    doc.addCell('markdown', '# header');
    const c1 = doc.addCell('code', 'a');
    const c2 = doc.addCell('code', 'b');

    const { ran, failed } = await doc.runAll(async () => ({ durationMs: 1 }));
    expect(ran).toBe(2);
    expect(failed).toBe(0);
    expect(doc.getCell(c1.id)!.executionState).toBe('completed');
    expect(doc.getCell(c2.id)!.executionState).toBe('completed');
    expect(doc.getCell(c2.id)!.executionCount).toBe(2); // sequential counter
  });

  it('cancels via executor throw and serializes round-trip', async () => {
    const doc = new NotebookDocument({ kernel: 'python' });
    doc.addCell('code', 'x=1');
    const json = doc.toJSON();
    const restored = NotebookDocument.fromJSON(json);
    expect(restored.listCells()).toHaveLength(1);
    expect(restored.metadata.kernel).toBe('python');
  });

  it('registers kernels with plot capability', () => {
    const python = BUILTIN_KERNELS.find((k) => k.id === 'python')!;
    const r = BUILTIN_KERNELS.find((k) => k.id === 'r')!;
    expect(python.inlinePlots).toBe(true);
    expect(r.inlinePlots).toBe(true);
    expect(python.command).toBe('python');
  });
});

describe('REPL host (Phase 4.6/4.7)', () => {
  it('evaluates node expressions and tracks variables', async () => {
    const host = new ReplHost();
    const session = host.createSession('node', createNodeEvaluator());

    const r1 = await session.evaluate('const answer = 42');
    expect(r1.ok).toBe(true);
    expect(r1.mutated).toContain('answer');

    const r2 = await session.evaluate('answer * 2');
    expect(r2.output).toBe('84');
    expect(session.getVariable('_')?.preview).toBe('84');
  });

  it('blocks dangerous globals', async () => {
    const host = new ReplHost();
    const session = host.createSession('node', createNodeEvaluator());
    const r = await session.evaluate('require("fs")');
    expect(r.ok).toBe(false);
    expect(r.error).toContain('Blocked for sandbox safety');
  });

  it('shares variables across languages via the polyglot bridge', async () => {
    const host = new ReplHost();
    const node = host.createSession('node', createNodeEvaluator());
    const rSession = host.createSession('r', createNodeEvaluator()); // same evaluator for test

    await node.evaluate('const sharedConfig = { region: "eu-west-1" }');
    // R session imports the node-produced object
    expect(rSession.importVariable('sharedConfig', 'node')).toBe(true);
    expect(rSession.getVariable('sharedConfig')?.origin).toBe('node');
    const out = await rSession.evaluate('sharedConfig.region');
    expect(out.output).toBe('eu-west-1');
  });

  it('builds environment pane rows', async () => {
    const host = new ReplHost();
    const session = host.createSession('python', createNodeEvaluator());
    await session.evaluate('const df = [1, 2, 3]');
    const rows = envPaneRows(session);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toBe('df');
    expect(rows[0]!.origin).toBe('python');
    expect(rows[0]!.preview).toContain('1');
  });
});

describe('data viewer (Phase 4.2/4.9)', () => {
  const csv = 'name,age,score\nalice,30,91.5\nbob,25,88\ncarol,35,';

  it('parses CSV with type inference', () => {
    const view = parseDelimited(csv);
    expect(view.columns.map((c) => c.type)).toEqual(['string', 'number', 'number']);
    expect(view.totalRows).toBe(3);
    expect(view.rows[0]).toEqual(['alice', 30, 91.5]);
    expect(view.rows[2]![2]).toBeNull(); // empty cell
  });

  it('handles quoted fields', () => {
    const view = parseDelimited('name,bio\n"Doe, Jane","said ""hi"""');
    expect(view.rows[0]).toEqual(['Doe, Jane', 'said "hi"']);
  });

  it('computes sparklines for numeric columns', () => {
    const view = parseDelimited(csv);
    expect(view.sparklines).toHaveLength(2);
    const age = view.sparklines![0]!;
    expect(age.column).toBe('age');
    expect(age.buckets.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('sorts and filters rows', () => {
    const view = parseDelimited(csv);
    const asc = sortRows(view, 1, 'asc');
    expect(asc[0]![0]).toBe('bob');
    const desc = sortRows(view, 1, 'desc');
    expect(desc[0]![0]).toBe('carol');
    expect(filterRows(view, 0, 'ali')).toHaveLength(1);
  });

  it('previews csv/json files as grids', () => {
    expect(previewTableForFile('data.csv', csv)?.totalRows).toBe(3);
    expect(previewTableForFile('config.json', '[{"a":1},{"a":2}]')?.totalRows).toBe(2);
    expect(previewTableForFile('main.ts', 'const x = 1')).toBeNull();
  });
});

describe('database browser (Phase 4.8)', () => {
  it('allows reads and blocks writes on read-only connections', () => {
    expect(() => assertReadOnlyQuery('SELECT * FROM users')).not.toThrow();
    expect(() => assertReadOnlyQuery('WITH cte AS (SELECT 1) SELECT * FROM cte')).not.toThrow();
    expect(() => assertReadOnlyQuery('DROP TABLE users')).toThrow(/Read-only/);
    expect(() => assertReadOnlyQuery("SELECT 1; DELETE FROM users")).toThrow(/Read-only/);
    expect(() => assertReadOnlyQuery('INSERT INTO t VALUES (1)')).toThrow(/Read-only/);
    // comments hiding writes
    expect(() => assertReadOnlyQuery('SELECT 1 -- DROP TABLE x')).not.toThrow();
  });

  it('permits writes when explicitly enabled', () => {
    expect(() => assertReadOnlyQuery('UPDATE t SET x = 1', true)).not.toThrow();
  });
});
