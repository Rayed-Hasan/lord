// LORD IDE — Lightweight client-side session telemetry
// Tracks startup time, action latency, errors, and failed lifecycle runs so
// responsiveness and failures are observable in the UI and tests.

export interface TelemetryEvent {
  at: number;
  kind: 'startup' | 'action' | 'error' | 'run-failed' | 'recovery';
  name: string;
  durationMs?: number;
  detail?: string;
}

export interface SessionTelemetrySnapshot {
  startupMs: number | null;
  lastActionLatencyMs: number | null;
  errorCount: number;
  failedRunsCount: number;
  recentEvents: TelemetryEvent[];
}

const TELEMETRY_STORAGE_KEY = 'lord.ide.telemetry.v1';
interface PersistedTelemetrySummary {
  version: 1;
  startupMs: number | null;
  lastActionLatencyMs: number | null;
  errorCount: number;
  failedRunsCount: number;
}

class SessionTelemetry {
  private startupMs: number | null = null;
  private lastActionLatencyMs: number | null = null;
  private errorCount = 0;
  private failedRunsCount = 0;
  private events: TelemetryEvent[] = [];

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(TELEMETRY_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<PersistedTelemetrySummary>;
      if (saved.version !== 1) return;
      this.startupMs = this.validDuration(saved.startupMs);
      this.lastActionLatencyMs = this.validDuration(saved.lastActionLatencyMs);
      this.errorCount = this.validCount(saved.errorCount);
      this.failedRunsCount = this.validCount(saved.failedRunsCount);
    } catch {
      // Corrupt or unavailable local storage must not block IDE startup.
    }
  }

  public recordStartup(ms: number): void {
    this.startupMs = Math.round(ms);
    this.push({ at: Date.now(), kind: 'startup', name: 'ide-ready', durationMs: this.startupMs });
  }

  public recordAction(name: string, durationMs: number): void {
    this.lastActionLatencyMs = Math.round(durationMs);
    this.push({ at: Date.now(), kind: 'action', name, durationMs: this.lastActionLatencyMs });
  }

  public recordError(name: string, detail: string): void {
    this.errorCount += 1;
    this.push({ at: Date.now(), kind: 'error', name, detail: detail.slice(0, 300) });
  }

  public recordFailedRun(runId: string, detail?: string): void {
    this.failedRunsCount += 1;
    this.push({ at: Date.now(), kind: 'run-failed', name: runId, detail });
  }

  public recordRecovery(detail: string): void {
    this.push({ at: Date.now(), kind: 'recovery', name: 'session-restore', detail });
  }

  public snapshot(): SessionTelemetrySnapshot {
    return {
      startupMs: this.startupMs,
      lastActionLatencyMs: this.lastActionLatencyMs,
      errorCount: this.errorCount,
      failedRunsCount: this.failedRunsCount,
      recentEvents: [...this.events],
    };
  }

  private push(ev: TelemetryEvent): void {
    this.events.push(ev);
    if (this.events.length > 50) this.events.shift();
    this.persistSummary();
  }

  private validDuration(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 3_600_000
      ? Math.round(value)
      : null;
  }

  private validCount(value: unknown): number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      ? Math.min(value, 1_000_000_000)
      : 0;
  }

  private persistSummary(): void {
    if (typeof window === 'undefined') return;
    const summary: PersistedTelemetrySummary = {
      version: 1,
      startupMs: this.startupMs,
      lastActionLatencyMs: this.lastActionLatencyMs,
      errorCount: this.errorCount,
      failedRunsCount: this.failedRunsCount,
    };
    try {
      window.localStorage.setItem(TELEMETRY_STORAGE_KEY, JSON.stringify(summary));
    } catch {
      // Session counters are best effort and contain no file paths or event details.
    }
  }
}

export const sessionTelemetry = new SessionTelemetry();
