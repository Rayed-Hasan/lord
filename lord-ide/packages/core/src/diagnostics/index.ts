// LORD IDE — Crash Reporting & Diagnostics (Phase 9.10)
// Captures uncaught errors into actionable crash dumps: what failed, on
// which platform, with which versions, and the recent event trail leading
// up to it. Dumps are local by default and redacted before any transport —
// opt-in telemetry decides whether they ever leave the machine.
// Zed crashes/system_specs inspired.

import { cpus, totalmem, freemem, platform, arch } from 'os';
import { lordBus } from '../events/index.js';
import { EVENTS } from '../constants/index.js';
import { errorMessage } from '../utils/index.js';

export interface SystemSpecs {
  platform: string;
  arch: string;
  nodeVersion: string;
  appVersion: string;
  cpus: number;
  totalMemoryBytes: number;
  freeMemoryBytes: number;
}

export interface CrashEvent {
  at: number;
  event: string;
  detail?: string;
}

export interface CrashDump {
  id: string;
  timestamp: number;
  kind: 'uncaughtException' | 'unhandledRejection' | 'manual';
  message: string;
  stack?: string;
  system: SystemSpecs;
  /** Ring buffer of recent IDE events for context (redacted). */
  recentEvents: CrashEvent[];
  /** One-line remediation hint derived from the error. */
  actionable: string;
}

/** Collect the host's specs (safe to call in renderer or main). */
export function collectSystemSpecs(appVersion = '0.1.0'): SystemSpecs {
  const proc = typeof process !== 'undefined' ? process : undefined;
  return {
    platform: proc?.platform ?? platform(),
    arch: proc?.arch ?? arch(),
    nodeVersion: proc?.versions?.node ?? 'unknown',
    appVersion,
    cpus: cpus().length,
    totalMemoryBytes: totalmem(),
    freeMemoryBytes: freemem(),
  };
}

// ─── Redaction ───────────────────────────────────────────────────────────────

const SECRET_PATTERNS: RegExp[] = [
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/g, // OpenAI/Anthropic-style keys
  /\bgh[pousr]_[A-Za-z0-9]{16,}\b/g, // GitHub tokens
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key ids
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, // Slack tokens
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, // emails
];

/**
 * Strip credentials and PII from free text before a dump is written or
 * shipped. Applied to every message, stack, and event detail.
 */
export function redactSecrets(text: string): string {
  let out = text;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, '[redacted]');
  }
  // Bearer/Authorization headers in any casing (with or without quotes)
  out = out.replace(
    /\b((?:authorization|auth|api[-_]?key|access[-_]?token)["']?\s*[:=]\s*["']?)(?:bearer\s+)?[^\s"',;)}]+/gi,
    '$1[redacted]',
  );
  // Bare bearer tokens wherever they appear
  out = out.replace(/\bbearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi, 'Bearer [redacted]');
  // Absolute home directories → ~ (machine identity leak)
  out = out.replace(/\/Users\/[^/\s"']+/g, '/Users/[redacted]');
  out = out.replace(/\bC:\\Users\\[^\\\s"']+/gi, 'C:\\Users\\[redacted]');
  return out;
}

// ─── Actionable hints ────────────────────────────────────────────────────────

/** Derive a one-line remediation hint from an error message/stack. */
export function actionableHint(kind: string, message: string, stack?: string): string {
  const text = `${message} ${stack ?? ''}`;
  if (/EACCES|EPERM|permission denied/i.test(text)) {
    return 'Filesystem permission denied — check folder/file ownership, or run LORD with access to the workspace.';
  }
  if (/ENOMEM|heap out of memory|Allocation failed/i.test(text)) {
    return 'Out of memory — close other windows/apps; for large repos raise Node heap (NODE_OPTIONS=--max-old-space-size=8192).';
  }
  if (/Cannot find module|MODULE_NOT_FOUND/i.test(text)) {
    return 'Missing dependency — run `pnpm install` in the workspace, then rebuild.';
  }
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|getaddrinfo/i.test(text)) {
    return 'Network unreachable — check connectivity/proxy settings; offline mode still works for editing.';
  }
  if (/certificate|CERT_/i.test(text)) {
    return 'TLS certificate failure — verify system clock and corporate proxy certificates.';
  }
  if (/EPIPE|write EPIPE|channel closed/i.test(text)) {
    return 'Child process pipe closed — restart the terminal/agent task.';
  }
  if (kind === 'unhandledRejection') {
    return 'Unhandled promise rejection — add a .catch or await the operation; see stack for the call site.';
  }
  return 'Unexpected crash — file an issue with this dump (secrets are redacted): https://github.com/lordide/lord-ide/issues';
}

// ─── Crash reporter ──────────────────────────────────────────────────────────

export interface CrashReporterOptions {
  appVersion?: string;
  /** Size of the event ring buffer attached to each dump. */
  recentEvents?: number;
  /** Where dumps go. Default: keep in memory + on(lordBus). */
  onDump?: (dump: CrashDump) => void | Promise<void>;
  /** Opt-in transport for remote upload (never called without consent). */
  upload?: (dump: CrashDump) => void | Promise<void>;
  now?: () => number;
}

const DEFAULT_EVENT_RING = 50;

/**
 * Captures crashes into redacted, actionable dumps. Keeps a ring buffer
 * of recent IDE events (session starts, test runs, config changes) so the
 * dump shows what happened *before* the failure.
 */
export class CrashReporter {
  private readonly options: CrashReporterOptions;
  private readonly events: CrashEvent[] = [];
  private readonly dumps: CrashDump[] = [];
  private readonly now: () => number;
  private counter = 0;
  private unsubscribe: (() => void)[] = [];
  private installed = false;

  constructor(options: CrashReporterOptions = {}) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  /** Start recording IDE events from the bus (session/test/config trail). */
  public attachEventTrail(): void {
    if (this.installed) return;
    this.installed = true;
    const record = (event: string) => (payload: unknown) =>
      this.recordEvent(event, safeDetail(payload));
    this.unsubscribe.push(
      lordBus.on(EVENTS.AGENT_SESSION_START, record('agent.session.start')),
      lordBus.on(EVENTS.AGENT_SESSION_END, record('agent.session.end')),
      lordBus.on(EVENTS.TEST_RUN_START, record('test.run.start')),
      lordBus.on(EVENTS.TEST_RUN_END, record('test.run.end')),
      lordBus.on(EVENTS.MCP_SERVER_CONNECT, record('mcp.server.connect')),
      lordBus.on(EVENTS.MCP_SERVER_DISCONNECT, record('mcp.server.disconnect')),
      lordBus.on(EVENTS.CONFIG_CHANGE, record('config.change')),
    );
  }

  public detachEventTrail(): void {
    for (const off of this.unsubscribe) off();
    this.unsubscribe = [];
    this.installed = false;
  }

  /** Add an event to the context ring buffer (oldest evicted). */
  public recordEvent(event: string, detail?: string): void {
    const ring = this.options.recentEvents ?? DEFAULT_EVENT_RING;
    this.events.push({
      at: this.now(),
      event,
      ...(detail !== undefined ? { detail: redactSecrets(detail.slice(0, 500)) } : {}),
    });
    if (this.events.length > ring) this.events.splice(0, this.events.length - ring);
  }

  /** Build a dump from any error — used by handlers and manual capture. */
  public capture(
    error: unknown,
    kind: CrashDump['kind'] = 'manual',
  ): CrashDump {
    const message = errorMessage(error);
    const stack = error instanceof Error && error.stack ? error.stack : undefined;
    const dump: CrashDump = {
      id: `crash-${++this.counter}-${this.now().toString(36)}`,
      timestamp: this.now(),
      kind,
      message: redactSecrets(message),
      ...(stack !== undefined ? { stack: redactSecrets(stack) } : {}),
      system: collectSystemSpecs(this.options.appVersion ?? '0.1.0'),
      recentEvents: [...this.events],
      actionable: actionableHint(kind, message, stack),
    };
    this.dumps.push(dump);
    void this.options.onDump?.(dump);
    return dump;
  }

  /**
   * Install process-level handlers (main process only). Returns an
   * uninstall function. Handlers record but do NOT swallow the error —
   * the process decides its exit policy.
   */
  public install(): () => void {
    const onException = (err: unknown) => {
      this.capture(err, 'uncaughtException');
    };
    const onRejection = (reason: unknown) => {
      this.capture(reason, 'unhandledRejection');
    };
    process.on('uncaughtException', onException);
    process.on('unhandledRejection', onRejection);
    return () => {
      process.off('uncaughtException', onException);
      process.off('unhandledRejection', onRejection);
    };
  }

  /** All captured dumps (diagnostics panel reads this). */
  public list(): CrashDump[] {
    return [...this.dumps];
  }

  public latest(): CrashDump | undefined {
    return this.dumps[this.dumps.length - 1];
  }

  /**
   * Ship dumps to the remote transport — only when the user opted in
   * (telemetryEnabled). Returns the number uploaded (0 when opted out).
   */
  public async uploadPending(optedIn: boolean): Promise<number> {
    if (!optedIn || !this.options.upload) return 0;
    let uploaded = 0;
    for (const dump of this.dumps) {
      await this.options.upload(dump);
      uploaded++;
    }
    return uploaded;
  }

  /** Render a dump as a shareable markdown report for GitHub issues. */
  public static formatReport(dump: CrashDump): string {
    const lines = [
      `## LORD IDE Crash Report`,
      ``,
      `- **ID:** \`${dump.id}\``,
      `- **When:** ${new Date(dump.timestamp).toISOString()}`,
      `- **Kind:** ${dump.kind}`,
      `- **Version:** ${dump.system.appVersion} (${dump.system.platform}/${dump.system.arch}, node ${dump.system.nodeVersion})`,
      ``,
      `### Error`,
      '```',
      dump.message,
      '```',
    ];
    if (dump.stack) lines.push('', '### Stack', '```', dump.stack, '```');
    if (dump.recentEvents.length > 0) {
      lines.push('', '### Recent activity');
      for (const e of dump.recentEvents.slice(-10)) {
        lines.push(`- \`${new Date(e.at).toISOString()}\` ${e.event}${e.detail ? ` — ${e.detail}` : ''}`);
      }
    }
    lines.push('', `### Suggested action`, dump.actionable);
    return lines.join('\n');
  }
}

/** Best-effort safe detail extraction from an event payload. */
function safeDetail(payload: unknown): string | undefined {
  if (payload === null || payload === undefined) return undefined;
  if (typeof payload === 'string') return payload;
  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const key = obj['framework'] ?? obj['provider'] ?? obj['id'] ?? obj['event'];
    if (typeof key === 'string') return key;
  }
  return undefined;
}
