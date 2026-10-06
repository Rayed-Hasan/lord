// LORD IDE — Performance Telemetry (Phase 9.2) + Opt-in Dashboard (Phase 10.9)
// Tracks IDE responsiveness, startup time, and memory usage so regressions
// surface before users feel them. Strictly opt-in: nothing leaves the machine
// until the developer enables telemetry in Settings → Privacy, and even then
// events are aggregated locally first (the dashboard reads the same buffer).
// Zed telemetry/ztracing + ZCode telemetry inspired.

import { lordBus } from '../events/index.js';
import { EVENTS } from '../constants/index.js';

/** A single telemetry measurement collected by the IDE. */
export interface TelemetryEvent {
  /** Dotted metric name, e.g. 'editor.input.latency' or 'ide.startup'. */
  name: string;
  /** Millisecond value for timing metrics; count value for counters. */
  value: number;
  timestamp: number;
  /** Optional low-cardinality context (never user content or file paths). */
  tags?: Record<string, string>;
}

export interface TelemetryOptions {
  /** Local retention window — events older than this are dropped. */
  maxAgeMs?: number;
  /** Hard cap on buffered events (ring-buffer semantics). */
  maxEvents?: number;
  /** Opt-in flag. Off by default — matches DEFAULT_CONFIG.telemetryEnabled. */
  enabled?: boolean;
  /** Clock injection for tests. */
  now?: () => number;
  /** Sink invoked on flush (the reporter). Defaults to a no-op. */
  reporter?: (events: TelemetryEvent[]) => void | Promise<void>;
}

const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24h
const DEFAULT_MAX_EVENTS = 5_000;

/**
 * Performance telemetry buffer.
 *
 * - `record()` buffers locally, always (the IDE's own diagnostics read it).
 * - `flush()` only forwards to the reporter when opt-in is enabled.
 * - Personal data (file paths, prompts, keys) must never be tagged on.
 */
export class TelemetryBuffer {
  private events: TelemetryEvent[] = [];
  private readonly maxAgeMs: number;
  private readonly maxEvents: number;
  private readonly now: () => number;
  private readonly reporter: (events: TelemetryEvent[]) => void | Promise<void>;
  private enabled: boolean;

  constructor(options: TelemetryOptions = {}) {
    this.maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
    this.maxEvents = options.maxEvents ?? DEFAULT_MAX_EVENTS;
    this.now = options.now ?? Date.now;
    this.reporter = options.reporter ?? (() => {});
    this.enabled = options.enabled ?? false;
  }

  /** Opt-in / opt-out at runtime (Settings → Privacy toggle). */
  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /** Buffer a measurement. Applies the retention window and size cap. */
  public record(name: string, value: number, tags?: Record<string, string>): TelemetryEvent {
    const event: TelemetryEvent = tags
      ? { name, value, timestamp: this.now(), tags }
      : { name, value, timestamp: this.now() };
    this.events.push(event);
    this.prune();
    return event;
  }

  /** Time a synchronous operation and buffer the duration in ms. */
  public time<T>(name: string, fn: () => T, tags?: Record<string, string>): T {
    const started = this.now();
    try {
      return fn();
    } finally {
      this.record(name, this.now() - started, tags);
    }
  }

  /** Time an async operation and buffer the duration in ms. */
  public async timeAsync<T>(
    name: string,
    fn: () => Promise<T>,
    tags?: Record<string, string>,
  ): Promise<T> {
    const started = this.now();
    try {
      return await fn();
    } finally {
      this.record(name, this.now() - started, tags);
    }
  }

  /** Drop events outside the retention window / beyond the size cap. */
  private prune(): void {
    const cutoff = this.now() - this.maxAgeMs;
    if (this.events.length > this.maxEvents) {
      this.events = this.events.slice(this.events.length - this.maxEvents);
    }
    if (this.events.length > 0 && this.events[0]!.timestamp < cutoff) {
      this.events = this.events.filter((e) => e.timestamp >= cutoff);
    }
  }

  /** All retained events (local dashboard reads this). */
  public snapshot(): TelemetryEvent[] {
    this.prune();
    return [...this.events];
  }

  /** Clear the local buffer (privacy: "delete my data"). */
  public clear(): void {
    this.events = [];
  }

  /**
   * Forward buffered events to the reporter. A no-op (returns 0) while
   * telemetry is opted out — the success criterion for 10.9.
   */
  public async flush(): Promise<number> {
    if (!this.enabled || this.events.length === 0) return 0;
    const batch = this.snapshot();
    await this.reporter(batch);
    const flushed = new Set(batch);
    this.events = this.events.filter((e) => !flushed.has(e));
    return batch.length;
  }
}

// ─── IDE-specific metrics (9.2) ───────────────────────────────────────────────

export interface StartupMetrics {
  /** ms from process start to first interactive frame. Target: <2000ms. */
  timeToInteractiveMs: number;
  /** ms spent in module loading before the shell renders. */
  moduleLoadMs: number;
  /** ms spent restoring workspace state (open files, layout). */
  workspaceRestoreMs: number;
  timestamp: number;
}

export interface ResponsivenessSample {
  /** Input→next-frame latency in ms. */
  latencyMs: number;
  /** The interaction that produced it ('typing', 'quick-open', 'palette'…). */
  interaction: string;
  timestamp: number;
}

export const STARTUP_BUDGET_MS = 2_000;
/** Interaction latency above this is a jank regression (>1 frame at 60fps). */
export const INPUT_LATENCY_BUDGET_MS = 16.7;

/**
 * Higher-level performance recorder on top of TelemetryBuffer: named
 * helpers for startup, input responsiveness, and memory sampling with
 * budget checks so CI/dev can assert targets (Phase 9 success criteria).
 */
export class PerformanceMonitor {
  private readonly buffer: TelemetryBuffer;
  private readonly now: () => number;
  private startup: StartupMetrics | null = null;
  private lastInputAt = 0;

  constructor(buffer: TelemetryBuffer, now: () => number = Date.now) {
    this.buffer = buffer;
    this.now = now;
  }

  /** Record the cold-start breakdown. Returns true when within budget. */
  public recordStartup(metrics: Omit<StartupMetrics, 'timestamp'>): boolean {
    const full: StartupMetrics = { ...metrics, timestamp: this.now() };
    this.startup = full;
    this.buffer.record('ide.startup.tti', full.timeToInteractiveMs);
    this.buffer.record('ide.startup.moduleLoad', full.moduleLoadMs);
    this.buffer.record('ide.startup.workspaceRestore', full.workspaceRestoreMs);
    return full.timeToInteractiveMs <= STARTUP_BUDGET_MS;
  }

  public getStartup(): StartupMetrics | null {
    return this.startup;
  }

  /** Mark the instant user input arrived (called from the key handler). */
  public markInput(interaction = 'typing'): void {
    this.lastInputAt = this.now();
    void interaction;
  }

  /**
   * Mark the frame that processed the input; records input→frame latency.
   * Returns true when within the 60fps frame budget.
   */
  public markFrame(interaction = 'typing'): boolean {
    const latency = this.now() - this.lastInputAt;
    this.buffer.record('editor.input.latency', latency, { interaction });
    return latency <= INPUT_LATENCY_BUDGET_MS;
  }

  /** Record a memory-usage sample in bytes. */
  public recordMemory(heapUsedBytes: number, rssBytes: number): void {
    this.buffer.record('ide.memory.heapUsed', heapUsedBytes);
    this.buffer.record('ide.memory.rss', rssBytes);
  }

  /** Read the current process memory and record it (host-agnostic). */
  public sampleMemory(): { heapUsed: number; rss: number } {
    const mem = typeof process !== 'undefined' ? process.memoryUsage() : { heapUsed: 0, rss: 0 };
    this.recordMemory(mem.heapUsed, mem.rss);
    return mem;
  }

  public get bufferRef(): TelemetryBuffer {
    return this.buffer;
  }
}

// ─── Opt-in dashboard (10.9) ──────────────────────────────────────────────────

export interface DashboardSummary {
  /** Whether the user has opted in (events never leave without this). */
  optedIn: boolean;
  totalEvents: number;
  /** Distinct metric names with aggregate stats. */
  metrics: Array<{
    name: string;
    count: number;
    p50: number;
    p95: number;
    max: number;
    unit: 'ms' | 'bytes' | 'count';
  }>;
  /** Startup health against the <2s budget. */
  startup: { ttiMs: number | null; budgetMs: number; withinBudget: boolean | null };
  /** Input latency health against the 16.7ms frame budget. */
  input: { p95Ms: number | null; budgetMs: number; withinBudget: boolean | null };
  /** Oldest/newest event age in ms. */
  retentionMs: number;
}

function unitFor(name: string): 'ms' | 'bytes' | 'count' {
  if (name.includes('memory')) return 'bytes';
  if (name.includes('latency') || name.startsWith('ide.startup') || name.endsWith('Duration')) {
    return 'ms';
  }
  return 'count';
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)]!;
}

/**
 * Aggregate the local telemetry buffer into a settings-page summary.
 * Pure read — never sends anything anywhere.
 */
export function buildDashboard(buffer: TelemetryBuffer, optedIn: boolean): DashboardSummary {
  const events = buffer.snapshot();
  const byName = new Map<string, number[]>();
  for (const e of events) {
    const arr = byName.get(e.name) ?? [];
    arr.push(e.value);
    byName.set(e.name, arr);
  }

  const metrics = Array.from(byName.entries())
    .map(([name, values]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return {
        name,
        count: sorted.length,
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        max: sorted[sorted.length - 1] ?? 0,
        unit: unitFor(name),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const tti = byName.get('ide.startup.tti');
  const latency = byName.get('editor.input.latency');
  const latencySorted = latency ? [...latency].sort((a, b) => a - b) : [];
  const p95Latency = latencySorted.length ? percentile(latencySorted, 95) : null;
  const ttiLast = tti && tti.length ? tti[tti.length - 1]! : null;

  const oldest = events.length ? events[0]!.timestamp : 0;
  const newest = events.length ? events[events.length - 1]!.timestamp : 0;

  return {
    optedIn,
    totalEvents: events.length,
    metrics,
    startup: {
      ttiMs: ttiLast,
      budgetMs: STARTUP_BUDGET_MS,
      withinBudget: ttiLast === null ? null : ttiLast <= STARTUP_BUDGET_MS,
    },
    input: {
      p95Ms: p95Latency,
      budgetMs: INPUT_LATENCY_BUDGET_MS,
      withinBudget: p95Latency === null ? null : p95Latency <= INPUT_LATENCY_BUDGET_MS,
    },
    retentionMs: oldest && newest ? newest - oldest : 0,
  };
}

/** Singleton buffer wired to the IDE's event bus (CONFIG_CHANGE toggles it). */
export const ideTelemetry = new TelemetryBuffer();

lordBus.on(EVENTS.CONFIG_CHANGE, (payload) => {
  const cfg = payload as { telemetryEnabled?: boolean };
  if (typeof cfg?.telemetryEnabled === 'boolean') {
    ideTelemetry.setEnabled(cfg.telemetryEnabled);
  }
});
