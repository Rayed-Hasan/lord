import { describe, it, expect } from 'vitest';
import {
  buildDashboard,
  recordRun,
  dashboardToMarkdown,
  type TestRunRecord,
} from '../src/dashboard/index.js';
import type { TestEntry } from '../src/coverage/index.js';

function entry(overrides: Partial<TestEntry> & { id: string; suite: string; name: string }): TestEntry {
  return {
    file: 'src/x.test.ts',
    recentRuns: [true, true, true],
    avgDurationMs: 50,
    lastRunAt: Date.now(),
    ...overrides,
  };
}

function run(overrides: Partial<TestRunRecord> & { id: string }): TestRunRecord {
  return {
    framework: 'vitest',
    startedAt: Date.now(),
    durationMs: 1000,
    passed: 1,
    failed: 0,
    skipped: 0,
    failures: [],
    ...overrides,
  };
}

describe('test dashboard (Phase 5.8)', () => {
  const entries: TestEntry[] = [
    entry({ id: '1', suite: 'auth', name: 'logs in', recentRuns: [true, true, true], avgDurationMs: 20 }),
    entry({ id: '2', suite: 'auth', name: 'logs out', recentRuns: [true, false, true], avgDurationMs: 30 }),
    entry({ id: '3', suite: 'auth', name: 'tokens refresh', recentRuns: [true, true, false], avgDurationMs: 40 }),
    entry({ id: '4', suite: 'payments', name: 'charges card', recentRuns: [false, false, false], avgDurationMs: 900 }),
    entry({ id: '5', suite: 'payments', name: 'refunds', recentRuns: [true, true, true], avgDurationMs: 1200 }),
    entry({
      id: '6',
      suite: 'flaky-suite',
      name: 'races conditions',
      recentRuns: [true, false, true, false, true],
      avgDurationMs: 60,
    }),
  ];

  it('aggregates suites and orders worst pass-rate first', () => {
    const dashboard = buildDashboard(entries);

    expect(dashboard.totals.tests).toBe(6);
    expect(dashboard.totals.suites).toBe(3);
    expect(dashboard.suites[0]!.suite).toBe('payments');
    expect(dashboard.suites[0]!.passRate).toBeCloseTo(0.5, 5);
    // auth: 3 tests, 'tokens refresh' last run failed → 2/3
    const auth = dashboard.suites.find((s) => s.suite === 'auth')!;
    expect(auth.total).toBe(3);
    expect(auth.passing).toBe(2);
    expect(auth.passRate).toBeCloseTo(2 / 3, 5);
  });

  it('counts flaky tests via the coverage classifier', () => {
    const dashboard = buildDashboard(entries);

    // [true,false,true] → 'flaky' (pass→fail ending); [true,false,true,false,true] → 'newly-flaky'
    expect(dashboard.totals.flaky).toBe(3);
    const statuses = new Map(dashboard.flakyTests.map((f) => [f.entry.id, f.status]));
    expect(statuses.get('2')).toBe('flaky');
    expect(statuses.get('3')).toBe('flaky');
    expect(statuses.get('6')).toBe('newly-flaky');
  });

  it('surfaces the slowest tests capped by slowCount', () => {
    const dashboard = buildDashboard(entries, [], { slowCount: 2 });

    expect(dashboard.slowestTests).toHaveLength(2);
    expect(dashboard.slowestTests[0]!.entry.id).toBe('5'); // 1200ms
    expect(dashboard.slowestTests[1]!.entry.id).toBe('4'); // 900ms
  });

  it('clusters failures by normalized message and tracks counts', () => {
    const history: TestRunRecord[] = [
      run({
        id: 'r1',
        passed: 0,
        failed: 2,
        failures: [
          { testName: 'payments > charges card', message: 'Timeout 5000ms exceeded waiting for #pay' },
          { testName: 'auth > tokens refresh', message: 'expect(received).toBe(expected)' },
        ],
      }),
      run({
        id: 'r2',
        passed: 1,
        failed: 2,
        failures: [
          { testName: 'payments > charges card', message: 'Timeout 8000ms exceeded waiting for #pay' },
          { testName: 'payments > charges card', message: 'Timeout 3000ms exceeded waiting for #pay' },
        ],
      }),
    ];

    const dashboard = buildDashboard(entries, history);
    const timeout = dashboard.failureClusters.find((c) => c.message.startsWith('Timeout'));
    expect(timeout).toBeDefined();
    expect(timeout!.count).toBe(3); // numbers normalized so all three cluster together
    expect(timeout!.tests).toContain('payments > charges card');
    expect(dashboard.failureClusters[0]!.count).toBeGreaterThanOrEqual(timeout!.count);
  });

  it('records runs with a cap and computes the pass-rate trend', () => {
    let history: TestRunRecord[] = [];
    for (let i = 0; i < 8; i++) {
      history = recordRun(history, run({ id: `r${i}`, passed: i < 4 ? 0 : 1, failed: i < 4 ? 1 : 0 }), 5);
    }
    expect(history).toHaveLength(5);
    expect(history[0]!.id).toBe('r3'); // oldest kept

    const dashboard = buildDashboard(entries, history);
    expect(dashboard.runs).toHaveLength(5);
    expect(dashboard.runs[0]!.passRate).toBe(0);
    expect(dashboard.runs[4]!.passRate).toBe(1);
  });

  it('renders a markdown view with all sections', () => {
    const dashboard = buildDashboard(
      entries,
      [
        run({ id: 'r1', failed: 1, failures: [{ testName: 'payments > charges card', message: 'Timeout exceeded' }] }),
        run({ id: 'r2', failed: 0 }),
      ],
      { slowCount: 3 },
    );
    const md = dashboardToMarkdown(dashboard);

    expect(md).toContain('## 🧪 Test Dashboard');
    expect(md).toContain('| Suite | Pass | Total | Flaky | Avg | Rate |');
    expect(md).toContain('### Flaky tests');
    expect(md).toContain('[newly-flaky] flaky-suite > races conditions');
    expect(md).toContain('### Slowest tests');
    expect(md).toContain('### Failure clusters');
    expect(md).toContain('### Trend (pass rate, last 2 runs)');
  });

  it('handles an empty workspace gracefully', () => {
    const dashboard = buildDashboard([], []);
    expect(dashboard.totals.tests).toBe(0);
    expect(dashboard.suites).toHaveLength(0);
    expect(dashboardToMarkdown(dashboard)).toContain('0/0 passing');
  });
});
