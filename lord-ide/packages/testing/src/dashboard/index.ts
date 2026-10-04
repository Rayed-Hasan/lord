// LORD IDE — Test Dashboard (Phase 5.8)
// Unified model behind the IDE's test dashboard panel: aggregates suite
// results, clusters failures, tracks flaky and slow tests, and renders a
// pass-rate trend across recent runs. NetBeans/IntelliJ test-results inspired.

import type { TestFailure } from '@lord/core';
import { classifyFlaky, type FlakyStatus, type TestEntry } from '../coverage/index.js';

/** One historical test run, aligned with the runner's TestRunResult. */
export interface TestRunRecord {
  id: string;
  framework: 'playwright' | 'vitest' | 'jest' | 'mocha' | 'testcontainers';
  startedAt: number;
  durationMs: number;
  passed: number;
  failed: number;
  skipped: number;
  failures: TestFailure[];
}

export interface SuiteSummary {
  suite: string;
  total: number;
  passing: number;
  failing: number;
  flaky: number;
  avgDurationMs: number;
  /** 0..1 share of currently-passing tests. */
  passRate: number;
}

export interface FailureCluster {
  /** First line of the failure message (numbers stripped) as the cluster key. */
  message: string;
  count: number;
  /** Tests affected, as "suite > name". */
  tests: string[];
  lastSeenAt: number;
}

export interface DashboardModel {
  generatedAt: number;
  totals: {
    tests: number;
    passing: number;
    failing: number;
    flaky: number;
    suites: number;
  };
  /** Suites ordered worst (lowest pass rate) first. */
  suites: SuiteSummary[];
  flakyTests: Array<{ entry: TestEntry; status: FlakyStatus }>;
  slowestTests: Array<{ entry: TestEntry; durationMs: number }>;
  failureClusters: FailureCluster[];
  /** Pass rate per historical run, oldest → newest. */
  runs: Array<{ id: string; startedAt: number; passRate: number; failed: number }>;
}

export interface DashboardOptions {
  /** Top-N slowest tests to surface. Default 5. */
  slowCount?: number;
  /** Max historical runs used for the trend. Default 20. */
  trendWindow?: number;
}

/** Append a run to the history (newest last), keeping at most `cap` entries. */
export function recordRun(
  history: TestRunRecord[],
  record: TestRunRecord,
  cap = 50,
): TestRunRecord[] {
  const next = [...history, record];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

function failureKey(message: string): string {
  const firstLine = message.split('\n')[0] ?? message;
  return firstLine.replace(/\d+/g, '#').trim();
}

/** Build the dashboard model from current test entries + run history. */
export function buildDashboard(
  entries: TestEntry[],
  runs: TestRunRecord[] = [],
  options: DashboardOptions = {},
): DashboardModel {
  const slowCount = options.slowCount ?? 5;
  const trendWindow = options.trendWindow ?? 20;

  // ── Suites ──────────────────────────────────────────────────────────────────
  const bySuite = new Map<string, TestEntry[]>();
  for (const entry of entries) {
    const list = bySuite.get(entry.suite) ?? [];
    list.push(entry);
    bySuite.set(entry.suite, list);
  }

  const suites: SuiteSummary[] = [...bySuite.entries()].map(([suite, list]) => {
    const passing = list.filter((e) => e.recentRuns[e.recentRuns.length - 1] !== false).length;
    const flaky = list.filter((e) => classifyFlaky(e) !== 'stable').length;
    const avgDurationMs = list.reduce((sum, e) => sum + e.avgDurationMs, 0) / Math.max(1, list.length);
    return {
      suite,
      total: list.length,
      passing,
      failing: list.length - passing,
      flaky,
      avgDurationMs: Math.round(avgDurationMs),
      passRate: list.length === 0 ? 1 : passing / list.length,
    };
  });
  suites.sort((a, b) => a.passRate - b.passRate || b.total - a.total);

  // ── Flaky + slow ────────────────────────────────────────────────────────────
  const flakyTests = entries
    .map((entry) => ({ entry, status: classifyFlaky(entry) }))
    .filter((f) => f.status !== 'stable')
    .sort((a, b) => a.status.localeCompare(b.status) || a.entry.name.localeCompare(b.entry.name));

  const slowestTests = [...entries]
    .sort((a, b) => b.avgDurationMs - a.avgDurationMs)
    .slice(0, slowCount)
    .map((entry) => ({ entry, durationMs: entry.avgDurationMs }));

  // ── Failure clusters (from the most recent run per test message) ────────────
  const clusters = new Map<string, FailureCluster>();
  for (const run of runs) {
    for (const failure of run.failures) {
      const key = failureKey(failure.message);
      const existing = clusters.get(key);
      const testLabel = failure.testName;
      if (existing) {
        existing.count++;
        existing.lastSeenAt = Math.max(existing.lastSeenAt, run.startedAt);
        if (!existing.tests.includes(testLabel)) existing.tests.push(testLabel);
      } else {
        clusters.set(key, {
          message: failure.message.split('\n')[0]?.trim() ?? failure.message,
          count: 1,
          tests: [testLabel],
          lastSeenAt: run.startedAt,
        });
      }
    }
  }
  const failureClusters = [...clusters.values()].sort(
    (a, b) => b.count - a.count || b.lastSeenAt - a.lastSeenAt,
  );

  // ── Run trend ───────────────────────────────────────────────────────────────
  const windowed = runs.slice(-trendWindow);
  const runsTrend = windowed.map((run) => {
    const total = run.passed + run.failed;
    return {
      id: run.id,
      startedAt: run.startedAt,
      passRate: total === 0 ? 1 : run.passed / total,
      failed: run.failed,
    };
  });

  const passing = entries.filter((e) => e.recentRuns[e.recentRuns.length - 1] !== false).length;

  return {
    generatedAt: Date.now(),
    totals: {
      tests: entries.length,
      passing,
      failing: entries.length - passing,
      flaky: flakyTests.length,
      suites: suites.length,
    },
    suites,
    flakyTests,
    slowestTests,
    failureClusters,
    runs: runsTrend,
  };
}

/** Render the dashboard as markdown for the terminal panel / agent reports. */
export function dashboardToMarkdown(dashboard: DashboardModel): string {
  const { totals } = dashboard;
  const lines: string[] = [
    `## 🧪 Test Dashboard`,
    '',
    `**${totals.passing}/${totals.tests} passing** · ${totals.failing} failing · ${totals.flaky} flaky · ${totals.suites} suites`,
    '',
  ];

  if (dashboard.suites.length > 0) {
    lines.push('| Suite | Pass | Total | Flaky | Avg | Rate |');
    lines.push('| :--- | ---: | ---: | ---: | ---: | ---: |');
    for (const s of dashboard.suites) {
      lines.push(
        `| ${s.suite} | ${s.passing} | ${s.total} | ${s.flaky} | ${s.avgDurationMs}ms | ${(s.passRate * 100).toFixed(0)}% |`,
      );
    }
    lines.push('');
  }

  if (dashboard.flakyTests.length > 0) {
    lines.push('### Flaky tests');
    for (const f of dashboard.flakyTests) {
      lines.push(`- [${f.status}] ${f.entry.suite} > ${f.entry.name}`);
    }
    lines.push('');
  }

  if (dashboard.slowestTests.length > 0) {
    lines.push('### Slowest tests');
    for (const s of dashboard.slowestTests) {
      lines.push(`- ${s.durationMs}ms — ${s.entry.suite} > ${s.entry.name}`);
    }
    lines.push('');
  }

  if (dashboard.failureClusters.length > 0) {
    lines.push('### Failure clusters');
    for (const c of dashboard.failureClusters) {
      lines.push(`- ×${c.count} — ${c.message}`);
      for (const test of c.tests) lines.push(`  - ${test}`);
    }
    lines.push('');
  }

  if (dashboard.runs.length > 1) {
    const blocks = '▁▂▃▄▅▆▇█';
    const spark = dashboard.runs
      .map((r) => blocks[Math.min(blocks.length - 1, Math.floor(r.passRate * (blocks.length - 1)))]!)
      .join('');
    lines.push(`### Trend (pass rate, last ${dashboard.runs.length} runs)`);
    lines.push(`\`${spark}\``);
  }

  return lines.join('\n');
}
