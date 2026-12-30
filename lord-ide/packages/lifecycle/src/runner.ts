// LORD IDE — Universal command runner for lifecycle tools (@lord/lifecycle)
// Structured argv execution with timeout, cancellation, output capture, and the
// same workspace/command guard used by the rest of LORD. Tools never pass a
// raw shell string; callers provide command + args.

import { execFile, spawn, type ChildProcess } from 'child_process';
import { validateTerminalCommand, type ShellCommandResult } from '@lord/core';
import { redactSecrets, sanitizeProcessEnv } from './policy.js';
import type { CommandSpec } from './types.js';

export class RunnerCancelledError extends Error {
  constructor(message = 'Command cancelled') {
    super(message);
    this.name = 'RunnerCancelledError';
  }
}

export interface ExecRequest extends CommandSpec {
  id?: string;
  signal?: AbortSignal;
  onOutput?: (stream: 'stdout' | 'stderr', chunk: string) => void;
}

export interface ExecResult extends ShellCommandResult {
  id: string;
  timedOut: boolean;
  cancelled: boolean;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}

export interface UniversalRunnerOptions {
  defaultTimeoutMs?: number;
  maxTimeoutMs?: number;
  maxOutputBytes?: number;
  killGraceMs?: number;
}

function needsShell(command: string): boolean {
  if (process.platform !== 'win32') return false;
  const bare = command.toLowerCase().replace(/\.(exe|cmd|bat)$/, '');
  return ['npx', 'pnpm', 'npm', 'yarn', 'bunx'].includes(bare);
}

function assertSafeArgv(command: string, args: string[]): void {
  if (!command.trim()) throw new Error('Empty command');
  if (command.length > 256) throw new Error('Command exceeds maximum length');
  if (args.length > 128) throw new Error('Too many command arguments');
  for (const arg of args) {
    if (typeof arg !== 'string') throw new Error('Command arguments must be strings');
    if (arg.length > 8192) throw new Error('Command argument exceeds maximum length');
  }
  // Fail closed for obviously destructive shell-shaped input even though we do
  // not invoke a shell for normal executables.
  validateTerminalCommand([command, ...args].join(' '));
}

function terminateProcessTree(child: ChildProcess, graceMs: number): () => void {
  const pid = child.pid;
  let killTimer: ReturnType<typeof setTimeout> | undefined;

  if (pid && process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }, () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // already exited
      }
    });
  } else if (pid && process.platform !== 'win32') {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {
        // already exited
      }
    }
    killTimer = setTimeout(() => {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        try {
          child.kill('SIGKILL');
        } catch {
          // already exited
        }
      }
    }, graceMs);
    killTimer.unref?.();
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      // already exited
    }
  }

  return () => {
    if (killTimer) clearTimeout(killTimer);
  };
}

/** Shared argv runner used by tests, plans, security scans, and deploy tasks. */
export class UniversalRunner {
  private readonly defaultTimeoutMs: number;
  private readonly maxTimeoutMs: number;
  private readonly maxOutputBytes: number;
  private readonly killGraceMs: number;
  private readonly active = new Map<string, ChildProcess>();

  constructor(options: UniversalRunnerOptions = {}) {
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 120_000;
    this.maxTimeoutMs = options.maxTimeoutMs ?? 600_000;
    this.maxOutputBytes = options.maxOutputBytes ?? 512 * 1024;
    this.killGraceMs = options.killGraceMs ?? 2_000;
  }

  public async exec(request: ExecRequest): Promise<ExecResult> {
    assertSafeArgv(request.command, request.args);
    if (request.signal?.aborted) throw new RunnerCancelledError();

    const id = request.id ?? `${request.command}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const timeoutMs = Math.min(
      Math.max(request.timeoutMs ?? this.defaultTimeoutMs, 1),
      this.maxTimeoutMs,
    );
    const env = sanitizeProcessEnv(request.env);
    const started = Date.now();

    return new Promise<ExecResult>((resolvePromise, rejectPromise) => {
      let child: ChildProcess;
      try {
        child = spawn(request.command, request.args, {
          cwd: request.cwd,
          env,
          shell: needsShell(request.command),
          detached: process.platform !== 'win32',
          windowsHide: true,
        });
      } catch (err) {
        rejectPromise(err instanceof Error ? err : new Error(String(err)));
        return;
      }

      this.active.set(id, child);
      let stdout = '';
      let stderr = '';
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let stdoutTruncated = false;
      let stderrTruncated = false;
      let settled = false;
      let timedOut = false;
      let cancelled = false;
      let clearKillTimer: (() => void) | undefined;

      const finish = (result: ExecResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearKillTimer?.();
        request.signal?.removeEventListener('abort', onAbort);
        this.active.delete(id);
        resolvePromise(result);
      };

      const fail = (err: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearKillTimer?.();
        request.signal?.removeEventListener('abort', onAbort);
        this.active.delete(id);
        rejectPromise(err instanceof Error ? err : new Error(String(err)));
      };

      const kill = () => {
        if (!clearKillTimer) {
          clearKillTimer = terminateProcessTree(child, this.killGraceMs);
        }
      };

      const onAbort = () => {
        cancelled = true;
        kill();
      };
      request.signal?.addEventListener('abort', onAbort, { once: true });

      const timer = setTimeout(() => {
        timedOut = true;
        kill();
      }, timeoutMs);

      child.stdout?.on('data', (chunk: Buffer) => {
        const text = redactSecrets(chunk.toString());
        stdoutBytes += chunk.length;
        if (stdoutBytes <= this.maxOutputBytes) {
          stdout += text;
          request.onOutput?.('stdout', text);
        } else if (!stdoutTruncated) {
          stdoutTruncated = true;
          stdout += `\n[LORD] stdout truncated after ${this.maxOutputBytes} bytes\n`;
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        const text = redactSecrets(chunk.toString());
        stderrBytes += chunk.length;
        if (stderrBytes <= this.maxOutputBytes) {
          stderr += text;
          request.onOutput?.('stderr', text);
        } else if (!stderrTruncated) {
          stderrTruncated = true;
          stderr += `\n[LORD] stderr truncated after ${this.maxOutputBytes} bytes\n`;
        }
      });

      child.on('error', (err) => {
        fail(err);
      });

      child.on('close', (code) => {
        const exitCode = timedOut ? 124 : cancelled ? 130 : (code ?? 1);
        const safeStderr = redactSecrets(
          cancelled
            ? `${stderr}\n[LORD] Cancelled by user`.trim()
            : timedOut
              ? `${stderr}\n[LORD] Timed out after ${timeoutMs}ms`.trim()
              : stderr,
        );
        finish({
          id,
          command: [request.command, ...request.args].join(' '),
          exitCode,
          stdout: redactSecrets(stdout),
          stderr: safeStderr,
          durationMs: Date.now() - started,
          timedOut,
          cancelled,
          stdoutTruncated,
          stderrTruncated,
        });
      });
    });
  }

  /** Cancel one active execution by id (used for cooperative cancellation). */
  public cancel(id: string): boolean {
    const child = this.active.get(id);
    if (!child) return false;
    terminateProcessTree(child, this.killGraceMs);
    return true;
  }

  public cancelAll(): void {
    for (const child of this.active.values()) {
      terminateProcessTree(child, this.killGraceMs);
    }
    this.active.clear();
  }
}
