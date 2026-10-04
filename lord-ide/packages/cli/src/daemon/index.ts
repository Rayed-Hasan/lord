// LORD IDE — Background Task Daemon Manager (Phase 6.4)
// Spawn, monitor, stream, and control long-running processes (dev servers,
// containers, watchers) without blocking the terminal. Output streams to
// subscribers in real time through an injectable process spawner, so the
// logic is fully testable and the desktop/TUI shells plug in their own
// transports. ZCode bash-background-lifecycle inspired.

import { spawn } from 'child_process';

export type BackgroundTaskState = 'pending' | 'running' | 'completed' | 'failed' | 'stopped';

export interface BackgroundTask {
  id: string;
  command: string;
  args: string[];
  cwd?: string;
  state: BackgroundTaskState;
  exitCode?: number;
  startedAt: number;
  endedAt?: number;
  outputBytes: number;
}

interface TaskRecord {
  task: BackgroundTask;
  chunks: string[];
  process?: ManagedProcess;
  outputSubscribers: Set<(chunk: string) => void>;
  stateSubscribers: Set<(task: BackgroundTask) => void>;
}

export interface ManagedProcess {
  pid?: number;
  onOutput(cb: (chunk: string, stream: 'stdout' | 'stderr') => void): void;
  onExit(cb: (code: number | null, signal: string | null) => void): void;
  kill(signal?: 'SIGTERM' | 'SIGKILL'): void;
}

export interface ProcessSpawner {
  spawn(command: string, args: string[], options: { cwd?: string; env?: Record<string, string> }): ManagedProcess;
}

/**
 * Commands that are .cmd shims on Windows (npx, pnpm, …) must spawn through
 * the shell; real executables must not, or argument quoting gets mangled.
 * Mirrors @lord/testing's rule.
 */
function needsShell(command: string): boolean {
  if (process.platform !== 'win32') return false;
  const bare = command.toLowerCase().replace(/\.(exe|cmd|bat)$/, '');
  return ['npx', 'pnpm', 'npm', 'yarn', 'bunx'].includes(bare);
}

export class NodeProcessSpawner implements ProcessSpawner {
  public spawn(command: string, args: string[], options: { cwd?: string; env?: Record<string, string> }): ManagedProcess {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      shell: needsShell(command),
      windowsHide: true,
    });
    return {
      ...(child.pid !== undefined ? { pid: child.pid } : {}),
      onOutput: (cb) => {
        child.stdout?.on('data', (d: Buffer) => cb(d.toString(), 'stdout'));
        child.stderr?.on('data', (d: Buffer) => cb(d.toString(), 'stderr'));
      },
      onExit: (cb) => child.on('close', (code, signal) => cb(code, signal)),
      kill: (signal = 'SIGTERM') => {
        child.kill(signal);
      },
    };
  }
}

export interface BackgroundManagerOptions {
  /** Output ring buffer size in chunks per task. Default 500. */
  maxChunks?: number;
}

export type OutputSubscription = (chunk: string) => void;
export type StateSubscription = (task: BackgroundTask) => void;

let taskCounter = 0;

export class BackgroundTaskManager {
  private readonly tasks = new Map<string, TaskRecord>();
  private readonly globalStateSubs = new Set<StateSubscription>();

  constructor(
    private readonly spawner: ProcessSpawner = new NodeProcessSpawner(),
    private readonly options: BackgroundManagerOptions = {},
  ) {}

  /** Spawn a long-running process and start streaming its output. */
  public spawn(
    command: string,
    args: string[],
    options: { cwd?: string; env?: Record<string, string> } = {},
  ): BackgroundTask {
    const id = `task-${++taskCounter}-${Date.now().toString(36)}`;
    const record: TaskRecord = {
      task: {
        id,
        command,
        args,
        ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
        state: 'running',
        startedAt: Date.now(),
        outputBytes: 0,
      },
      chunks: [],
      outputSubscribers: new Set(),
      stateSubscribers: new Set(),
    };
    this.tasks.set(id, record);

    const proc = this.spawner.spawn(command, args, options);
    record.process = proc;

    proc.onOutput((chunk) => {
      record.chunks.push(chunk);
      const max = this.options.maxChunks ?? 500;
      if (record.chunks.length > max) record.chunks.splice(0, record.chunks.length - max);
      record.task.outputBytes += chunk.length;
      for (const sub of record.outputSubscribers) sub(chunk);
    });

    proc.onExit((code, signal) => {
      const task = record.task;
      task.endedAt = Date.now();
      // A task we stopped ourselves reports 'stopped'; natural exits get their code.
      if (task.state === 'running') {
        task.state = code === 0 ? 'completed' : signal !== null && signal !== undefined ? 'stopped' : 'failed';
        task.exitCode = code ?? -1;
      }
      this.emitState(record);
    });

    this.emitState(record);
    return record.task;
  }

  /** Subscribe to an individual task's output stream. Returns an unsubscribe fn. */
  public stream(id: string, subscriber: OutputSubscription): () => void {
    const record = this.tasks.get(id);
    if (!record) throw new Error(`Unknown task: ${id}`);
    record.outputSubscribers.add(subscriber);
    return () => record.outputSubscribers.delete(subscriber);
  }

  /** Subscribe to a single task's state transitions. Returns an unsubscribe fn. */
  public subscribeState(id: string, subscriber: StateSubscription): () => void {
    const record = this.tasks.get(id);
    if (!record) throw new Error(`Unknown task: ${id}`);
    record.stateSubscribers.add(subscriber);
    return () => record.stateSubscribers.delete(subscriber);
  }

  /** Subscribe to every task's state transitions. Returns an unsubscribe fn. */
  public onStateChange(subscriber: StateSubscription): () => void {
    this.globalStateSubs.add(subscriber);
    return () => this.globalStateSubs.delete(subscriber);
  }

  /** Terminate a task: SIGTERM first; escalate on request. */
  public stop(id: string, force = false): boolean {
    const record = this.tasks.get(id);
    if (!record || record.task.endedAt !== undefined) return false;
    record.task.state = 'stopped';
    record.process?.kill(force ? 'SIGKILL' : 'SIGTERM');
    this.emitState(record);
    return true;
  }

  public get(id: string): BackgroundTask | undefined {
    return this.tasks.get(id)?.task;
  }

  public list(filter?: { state?: BackgroundTaskState; command?: string }): BackgroundTask[] {
    return [...this.tasks.values()]
      .map((r) => r.task)
      .filter(
        (t) =>
          (filter?.state === undefined || t.state === filter.state) &&
          (filter?.command === undefined || t.command.includes(filter.command)),
      );
  }

  /** Full buffered output, oldest → newest (optionally last N chunks). */
  public output(id: string, tailChunks = 200): string {
    const record = this.tasks.get(id);
    if (!record) return '';
    return record.chunks.slice(-tailChunks).join('');
  }

  /** Remove ended tasks from the tracker, keeping the most recent `keep`. */
  public prune(keep = 20): number {
    const ended = this.list().filter((t) => t.endedAt !== undefined);
    const removable = ended.slice(0, Math.max(0, ended.length - keep));
    for (const task of removable) this.tasks.delete(task.id);
    return removable.length;
  }

  private emitState(record: TaskRecord): void {
    for (const sub of record.stateSubscribers) sub(record.task);
    this.globalStateSubs.forEach((sub) => sub(record.task));
  }
}
