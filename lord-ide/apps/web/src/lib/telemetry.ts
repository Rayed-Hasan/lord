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

class SessionTelemetry {
  private startupMs: number | null = null;
  private lastActionLatencyMs: number | null = null;
  private errorCount = 0;
  private failedRunsCount = 0;
  private events: TelemetryEvent[] = [];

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
  }
}

export const sessionTelemetry = new SessionTelemetry();
