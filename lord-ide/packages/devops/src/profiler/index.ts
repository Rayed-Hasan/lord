// LORD IDE — Integrated CPU/Memory Profiler (Phase 9.1)
// Profile running applications without leaving the IDE: sample a process's
// CPU/memory on an interval, build a time-series, detect the hottest
// window (flame-chart source data), and flag regressions against budgets.
// IntelliJ built-in profiler + NetBeans profiler inspired.

import type { ShellCommandResult } from '@lord/core';

/** Transport the host injects (spawns real profiler commands per OS). */
export interface ProfilerExecutor {
  exec(command: string, args: string[], options?: { cwd?: string }): Promise<ShellCommandResult>;
}

export interface ProfileSample {
  timestamp: number;
  cpuPercent: number;
  rssBytes: number;
  heapUsedBytes?: number;
}

export interface FlameNode {
  name: string;
  /** Self time in ms within the profiled window. */
  selfMs: number;
  children: FlameNode[];
}

export interface ProfileReport {
  pid: number;
  startedAt: number;
  durationMs: number;
  samples: ProfileSample[];
  cpuAvg: number;
  cpuPeak: number;
  rssPeakBytes: number;
  /** Hottest contiguous window — where a flame chart would point first. */
  hottestWindow: { startMs: number; endMs: number; avgCpu: number } | null;
  flameRoot: FlameNode;
  /** Budget breaches (cpu budget % / rss budget bytes) for the UI. */
  breaches: string[];
}

export interface ProfilerBudget {
  cpuPercent?: number;
  rssBytes?: number;
}

// ─── Sampling the OS process table ────────────────────────────────────────

/**
 * Parse one line of `ps -p <pid> -o %cpu=,rss=` output.
 * rss is reported in KiB by ps on Linux/macOS.
 */
export function parsePsLine(line: string): { cpuPercent: number; rssBytes: number } | null {
  const parts = line.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const cpu = Number.parseFloat(parts[0]!);
  const rssKiB = Number.parseFloat(parts[1]!);
  if (Number.isNaN(cpu) || Number.isNaN(rssKiB)) return null;
  return { cpuPercent: cpu, rssBytes: Math.round(rssKiB * 1024) };
}

/**
 * Sample one process. Uses `ps` (POSIX) or `tasklist` (Windows) through
 * the injected executor — nothing runs without the host providing it.
 */
export async function sampleProcess(
  executor: ProfilerExecutor,
  pid: number,
  timestamp = Date.now(),
): Promise<ProfileSample | null> {
  const isWin = process.platform === 'win32';
  const result = isWin
    ? await executor.exec('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'])
    : await executor.exec('ps', ['-p', String(pid), '-o', '%cpu=,rss=']);
  if (result.exitCode !== 0) return null;

  if (isWin) {
    // "node.exe","1234","Console","1","123,456 K"
    const match = /"([^"]*)"\s*$/.exec(result.stdout.trim());
    const memText = (match?.[1] ?? '').replace(/[^0-9]/g, '');
    const memKiB = Number.parseFloat(memText);
    if (Number.isNaN(memKiB)) return null;
    return { timestamp, cpuPercent: 0, rssBytes: Math.round(memKiB * 1024) };
  }
  const parsed = parsePsLine(result.stdout);
  return parsed ? { timestamp, ...parsed } : null;
}

// ─── Analysis ───────────────────────────────────────────────────────────

/**
 * Find the hottest contiguous window (default 1s) in the time-series —
 * the first place a flame chart points. Returns null when too few samples.
 */
export function hottestWindow(
  samples: ProfileSample[],
  windowMs = 1000,
): ProfileReport['hottestWindow'] {
  if (samples.length < 2) return null;
  let best: ProfileReport['hottestWindow'] = null;
  let left = 0;
  for (let right = 0; right < samples.length; right++) {
    while (samples[right]!.timestamp - samples[left]!.timestamp > windowMs) left++;
    const window = samples.slice(left, right + 1);
    const avg = window.reduce((s, x) => s + x.cpuPercent, 0) / window.length;
    if (!best || avg > best.avgCpu) {
      best = {
        startMs: window[0]!.timestamp,
        endMs: window[window.length - 1]!.timestamp,
        avgCpu: avg,
      };
    }
  }
  return best;
}

/** Aggregate a profile into a report, applying budgets for breach checks. */
export function analyzeProfile(
  pid: number,
  samples: ProfileSample[],
  budget: ProfilerBudget = {},
  flameRoot: FlameNode = { name: 'root', selfMs: 0, children: [] },
): ProfileReport {
  const cpus = samples.map((s) => s.cpuPercent);
  const rss = samples.map((s) => s.rssBytes);
  const cpuAvg = cpus.length ? cpus.reduce((a, b) => a + b, 0) / cpus.length : 0;
  const cpuPeak = cpus.length ? Math.max(...cpus) : 0;
  const rssPeak = rss.length ? Math.max(...rss) : 0;

  const breaches: string[] = [];
  if (budget.cpuPercent !== undefined && cpuPeak > budget.cpuPercent) {
    breaches.push(`CPU peak ${cpuPeak.toFixed(1)}% exceeds budget ${budget.cpuPercent}%`);
  }
  if (budget.rssBytes !== undefined && rssPeak > budget.rssBytes) {
    breaches.push(
      `RSS peak ${(rssPeak / 1024 / 1024).toFixed(0)} MB exceeds budget ${(budget.rssBytes / 1024 / 1024).toFixed(0)} MB`,
    );
  }

  const durationMs =
    samples.length >= 2 ? samples[samples.length - 1]!.timestamp - samples[0]!.timestamp : 0;

  return {
    pid,
    startedAt: samples[0]?.timestamp ?? Date.now(),
    durationMs,
    samples,
    cpuAvg: Math.round(cpuAvg * 10) / 10,
    cpuPeak: Math.round(cpuPeak * 10) / 10,
    rssPeakBytes: rssPeak,
    hottestWindow: hottestWindow(samples),
    flameRoot,
    breaches,
  };
}

/** Merge stack samples into a flame tree (name → inclusive self time). */
export function buildFlameTree(
  stacks: Array<{ frames: string[]; durationMs: number }>,
): FlameNode {
  const root: FlameNode = { name: 'root', selfMs: 0, children: [] };
  const index = new Map<string, FlameNode>([['root', root]]);

  const childOf = (parent: FlameNode, name: string): FlameNode => {
    let node = parent.children.find((c) => c.name === name);
    if (!node) {
      node = { name, selfMs: 0, children: [] };
      parent.children.push(node);
      index.set(`${parent.name}>${name}`, node);
    }
    return node;
  };

  for (const sample of stacks) {
    const frames = sample.frames.length ? sample.frames : ['(idle)'];
    let node = root;
    node.selfMs += sample.durationMs;
    for (const frame of frames) node = childOf(node, frame);
    node.selfMs += sample.durationMs;
  }
  return root;
}

/** Total inclusive time of a flame subtree (self + children). */
export function inclusiveMs(node: FlameNode): number {
  return node.selfMs + node.children.reduce((sum, c) => sum + inclusiveMs(c), 0);
}

/** Flatten the flame tree into sorted paths (deepest hot frames first). */
export function hottestFrames(root: FlameNode, limit = 10): Array<{ path: string; selfMs: number }> {
  const out: Array<{ path: string; selfMs: number }> = [];
  const walk = (node: FlameNode, prefix: string): void => {
    const path = prefix ? `${prefix} → ${node.name}` : node.name;
    if (node !== root) out.push({ path, selfMs: node.selfMs });
    for (const child of node.children) walk(child, path);
  };
  walk(root, '');
  return out.sort((a, b) => b.selfMs - a.selfMs).slice(0, limit);
}

// ─── Profiler session ───────────────────────────────────────────────────

export interface ProfilerSessionOptions {
  intervalMs?: number;
  budget?: ProfilerBudget;
  now?: () => number;
}

/**
 * A live profiling session: samples on an interval, exposes the running
 * time-series, and finalizes into a ProfileReport. Fully driven by the
 * injected executor so tests never need a real process.
 */
export class ProfilerSession {
  private readonly samples: ProfileSample[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly options: ProfilerSessionOptions;
  private readonly now: () => number;

  constructor(
    private readonly executor: ProfilerExecutor,
    private readonly pid: number,
    options: ProfilerSessionOptions = {},
  ) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  /** Capture one sample immediately (also used by tests for determinism). */
  public async tick(): Promise<ProfileSample | null> {
    const sample = await sampleProcess(this.executor, this.pid, this.now());
    if (sample) this.samples.push(sample);
    return sample;
  }

  /** Start interval sampling. */
  public start(): void {
    if (this.timer) return;
    const interval = this.options.intervalMs ?? 1000;
    this.timer = setInterval(() => void this.tick(), interval);
    // Don't keep the process alive just for sampling.
    (this.timer as unknown as { unref?: () => void }).unref?.();
  }

  public stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  public getSamples(): ProfileSample[] {
    return [...this.samples];
  }

  /** Finalize: stop sampling and analyze (budgets applied). */
  public finish(flameRoot?: FlameNode): ProfileReport {
    this.stop();
    return analyzeProfile(
      this.pid,
      this.samples,
      this.options.budget ?? {},
      flameRoot ?? { name: 'root', selfMs: 0, children: [] },
    );
  }
}

/** Render a report as a compact terminal/panel summary. */
export function formatProfileReport(report: ProfileReport): string {
  const lines = [
    `PID ${report.pid} — ${report.durationMs}ms, ${report.samples.length} samples`,
    `CPU avg ${report.cpuAvg}% · peak ${report.cpuPeak}%`,
    `RSS peak ${(report.rssPeakBytes / 1024 / 1024).toFixed(1)} MB`,
  ];
  if (report.hottestWindow) {
    const w = report.hottestWindow;
    lines.push(
      `Hottest window: +${w.startMs - report.startedAt}ms → +${w.endMs - report.startedAt}ms (avg ${w.avgCpu.toFixed(1)}%)`,
    );
  }
  const top = hottestFrames(report.flameRoot, 3);
  for (const f of top) lines.push(`  ${f.selfMs.toFixed(1)}ms  ${f.path}`);
  for (const b of report.breaches) lines.push(`⚠ ${b}`);
  return lines.join('\n');
}
