import { describe, it, expect } from 'vitest';
import {
  parseGitLog,
  computeGraphLayout,
  planInteractiveRebase,
  rebaseTodoToText,
  parseConflictMarkers,
  resolveConflicts,
  hasConflictMarkers,
} from '../src/git/index.js';

describe('git log parsing (Phase 6.8)', () => {
  it('parses the three-line format from the UI log panel', () => {
    const log = [
      'a1b2c3|7f90e1|main;feature|Alice|2026-10-01|Add auth module',
      '7f90e1|3d4567|HEAD -> main|-|-|Fix CI',
      '3d4567||-|-|-|Initial commit',
    ].join('\n');
    const commits = parseGitLog(log);
    expect(commits).toHaveLength(3);
    expect(commits[0]!).toMatchObject({
      hash: 'a1b2c3',
      parents: ['7f90e1'],
      subject: 'Add auth module',
      author: 'Alice',
      refs: ['main', 'feature'],
    });
    expect(commits[1]!.refs).toEqual(['main']);
    expect(commits[2]!.parents).toEqual([]);
  });

  it('skips malformed lines', () => {
    const commits = parseGitLog('a1b2c3|7f90e1|main|Alice|2026-10-01|ok\nnot enough parts\n');
    expect(commits).toHaveLength(1);
  });
});

describe('branch graph layout (Phase 6.8)', () => {
  const commit = (hash: string, parents: string[]) => ({
    hash,
    parents,
    subject: `commit ${hash}`,
    author: 'dev',
    date: '2026-10-01',
    refs: [],
  });

  it('lays out linear history in one lane', () => {
    const rows = computeGraphLayout([
      commit('c3', ['c2']),
      commit('c2', ['c1']),
      commit('c1', ['c0']),
      commit('c0', []),
    ]);
    expect(rows.map((r) => r.lane)).toEqual([0, 0, 0, 0]);
    expect(rows.map((r) => r.laneCount)).toEqual([1, 1, 1, 1]);
    expect(rows[0]!.edges).toEqual([{ from: 0, to: 0 }]);
    expect(rows[3]!.edges).toEqual([]);
  });

  it('assigns distinct lanes to forked branches', () => {
    // e and b both descend from a → e holds lane 0, b forks to lane 1
    const rows = computeGraphLayout([
      commit('e', ['a']),
      commit('b', ['a']),
      commit('a', []),
    ]);
    expect(rows.map((r) => r.lane)).toEqual([0, 1, 0]);
    // feature branch edge crosses from lane 1 back to lane 0
    expect(rows[1]!.edges).toEqual([{ from: 1, to: 0 }]);
    // lane 1 opens only when the fork commit arrives, then collapses again
    expect(rows.map((r) => r.laneCount)).toEqual([1, 2, 1]);
  });

  it('routes merge edges across lanes', () => {
    // m3 merges m2 (main) and f2 (feature); f2 and m2 share base m1
    const rows = computeGraphLayout([
      commit('m3', ['m2', 'f2']),
      commit('m2', ['m1']),
      commit('f2', ['m1']),
      commit('m1', ['m0']),
      commit('m0', []),
    ]);
    const merge = rows[0]!;
    expect(merge.isMerge).toBe(true);
    expect(merge.laneCount).toBe(2);
    expect(merge.edges).toEqual([
      { from: 0, to: 0 },
      { from: 0, to: 1 },
    ]);
    // f2 on lane 1 links back to m1 on lane 0
    expect(rows[2]!.edges).toEqual([{ from: 1, to: 0 }]);
    // lanes collapse after the merge
    expect(rows[4]!.laneCount).toBe(1);
  });

  it('marks merges and counts lanes', () => {
    const rows = computeGraphLayout([
      commit('m3', ['m2', 'f2']),
      commit('m2', ['m1']),
      commit('f2', ['m1']),
      commit('m1', ['m0']),
      commit('m0', []),
    ]);
    expect(rows[0]!.isMerge).toBe(true);
    expect(rows[1]!.isMerge).toBe(false);
    expect(Math.max(...rows.map((r) => r.laneCount))).toBe(2);
    expect(rows[rows.length - 1]!.laneCount).toBe(1);
  });
});

describe('rebase planning (Phase 6.8)', () => {
  const head = (hash: string) => ({ hash, parents: [hash], subject: `commit ${hash}`, author: 'dev', date: '2026-10-01', refs: [] });

  it('plans picks with an default action map', () => {
    const plan = planInteractiveRebase([head('h1'), head('h2'), head('h3')], 'abc123');
    expect(plan.onto).toBe('abc123');
    expect(plan.todo).toHaveLength(3);
    expect(plan.todo.every((t) => t.action === 'pick')).toBe(true);
    expect(plan.dropped).toBe(0);
    expect(plan.squashed).toBe(0);
    expect(rebaseTodoToText(plan)).toContain('pick h1');
  });

  it('applies per-commit actions and counts drops/squashes', () => {
    const plan = planInteractiveRebase(
      [head('h1'), head('h2'), head('h3')],
      'abc123',
      { 'h2': 'squash', 'h3': 'drop' },
    );
    expect(plan.todo.map((t) => t.action)).toEqual(['pick', 'squash']);
    expect(plan.dropped).toBe(1);
    expect(plan.squashed).toBe(1);
    expect(() => planInteractiveRebase([head('h1')], 'abc', { 'nope': 'drop' })).toThrow('unknown commit');
  });
});

describe('merge conflict resolution (Phase 6.8)', () => {
  const conflict = `<<<<<<< HEAD
ours line one
ours line two
=======
theirs line one
theirs line two
>>>>>>> feature
clean line after`;

  it('parses markers into segments with conflictCount', () => {
    const file = parseConflictMarkers(conflict, 'src/app.ts');
    expect(file.path).toBe('src/app.ts');
    expect(file.conflictCount).toBe(1);
    const hunk = file.segments.find((s) => s.kind === 'conflict') as unknown as { ours: string; theirs: string };
    expect(hunk.ours).toContain('ours line one');
    expect(hunk.theirs).toContain('theirs line one');
  });

  it('reconstructs text beyond conflict regions', () => {
    const file = parseConflictMarkers(conflict, 'src/app.ts');
    // conflict starts at line 0 → [conflict, trailing text]
    expect(file.segments).toHaveLength(2);
    expect(file.segments[0]!.kind).toBe('conflict');
    expect(file.segments[1]!.kind).toBe('text');
    expect((file.segments[1] as { text: string }).text).toContain('clean line after');
  });

  it('resolves conflicts to ours, theirs, or union', () => {
    const file = parseConflictMarkers(conflict, 'src/app.ts');
    expect(resolveConflicts(file, 'ours')).toContain('ours line one');
    expect(resolveConflicts(file, 'ours')).not.toContain('theirs line one');
    expect(resolveConflicts(file, 'theirs')).toContain('theirs line one');
    expect(resolveConflicts(file, 'union')).toContain('ours line one');
    expect(resolveConflicts(file, 'union')).toContain('theirs line one');
    expect(resolveConflicts(file, 'union')).toContain('clean line after');
  });

  it('resolves per-hunk with a strategy function', () => {
    const file = parseConflictMarkers(conflict, 'src/app.ts');
    const seen: number[] = [];
    const resolved = resolveConflicts(file, (hunk, index) => {
      seen.push(index);
      return hunk.ours.includes('ours line one') ? 'theirs' : 'ours';
    });
    // the callback received the single hunk at index 0 and chose theirs
    expect(seen).toEqual([0]);
    expect(resolved).toContain('theirs line one');
    expect(resolved).not.toContain('ours line one');
    expect(resolved).toContain('clean line after');
  });

  it('detects conflict markers', () => {
    expect(hasConflictMarkers(conflict)).toBe(true);
    expect(hasConflictMarkers('no conflicts here')).toBe(false);
  });
});
