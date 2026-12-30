// LORD IDE — Debug Adapter Protocol client (@lord/core/language-intelligence)
// Minimal stdio DAP client: Content-Length framed JSON-RPC over a spawned
// adapter process. Complements the lifecycle runner — DAP sessions are
// interactive debug protocols, not batch checks/actions.

import { spawn, type ChildProcess } from 'child_process';

export interface DapMessage {
  seq: number;
  type: 'request' | 'response' | 'event';
  command?: string;
  event?: string;
  request_seq?: number;
  success?: boolean;
  message?: string;
  body?: unknown;
  arguments?: unknown;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export interface DapClientOptions {
  command: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  requestTimeoutMs?: number;
}

export type DapEventHandler = (message: DapMessage) => void;

/** Stdio DAP client speaking Content-Length framed JSON-RPC. */
export class DapClient {
  private readonly command: string;
  private readonly args: string[];
  private readonly cwd: string | undefined;
  private readonly env: Record<string, string> | undefined;
  private readonly requestTimeoutMs: number;
  private process: ChildProcess | null = null;
  private buffer = Buffer.alloc(0);
  private seq = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly eventHandlers = new Set<DapEventHandler>();
  private stderrTail = '';
  public state: 'idle' | 'starting' | 'running' | 'stopped' | 'failed' = 'idle';

  constructor(options: DapClientOptions) {
    this.command = options.command;
    this.args = options.args ?? [];
    this.cwd = options.cwd;
    this.env = options.env;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 30_000;
  }

  public get isRunning(): boolean {
    return this.state === 'running' || this.state === 'starting';
  }

  public getStderrTail(): string {
    return this.stderrTail;
  }

  public onEvent(handler: DapEventHandler): () => void {
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  public async start(): Promise<void> {
    if (this.isRunning) return;
    this.state = 'starting';
    this.buffer = Buffer.alloc(0);
    const child = spawn(this.command, this.args, {
      cwd: this.cwd,
      env: this.env ? { ...process.env, ...this.env } : process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.process = child;

    child.stdout?.on('data', (chunk: Buffer) => this.consume(chunk));
    child.stderr?.on('data', (chunk: Buffer) => {
      this.stderrTail = (this.stderrTail + chunk.toString()).slice(-8000);
    });
    child.on('error', (err) => {
      this.state = 'failed';
      this.rejectAll(err);
    });
    child.on('close', (code) => {
      this.state = 'stopped';
      this.process = null;
      this.rejectAll(new Error(`DAP adapter exited (code ${code ?? 'null'})`));
    });

    await new Promise<void>((resolvePromise, rejectPromise) => {
      child.once('spawn', () => {
        this.state = 'running';
        resolvePromise();
      });
      child.once('error', rejectPromise);
    });
  }

  /** Send a DAP request and await its response body. */
  public async request(command: string, args?: unknown): Promise<unknown> {
    if (!this.isRunning || !this.process?.stdin) {
      throw new Error('DAP client is not running');
    }
    const requestSeq = this.seq++;
    const message: DapMessage = {
      seq: requestSeq,
      type: 'request',
      command,
      ...(args !== undefined ? { arguments: args } : {}),
    };
    return new Promise<unknown>((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestSeq);
        rejectPromise(new Error(`DAP request '${command}' timed out`));
      }, this.requestTimeoutMs);
      this.pending.set(requestSeq, { resolve: resolvePromise, reject: rejectPromise, timer });
      this.send(message);
    });
  }

  /** Fire-and-forget DAP notification. */
  public notify(command: string, args?: unknown): void {
    if (!this.isRunning || !this.process?.stdin) return;
    this.send({
      seq: this.seq++,
      type: 'request', // DAP notifications share the request envelope minus response
      command,
      ...(args !== undefined ? { arguments: args } : {}),
    });
  }

  public async stop(): Promise<void> {
    if (this.isRunning) {
      try {
        await this.request('disconnect', { terminateDebuggee: true });
      } catch {
        // adapter may already be gone
      }
    }
    const child = this.process;
    this.process = null;
    this.state = 'stopped';
    this.rejectAll(new Error('DAP client stopped'));
    try {
      child?.kill();
    } catch {
      // ignore
    }
  }

  private send(message: DapMessage): void {
    const stdin = this.process?.stdin;
    if (!stdin) return;
    const json = JSON.stringify(message);
    stdin.write(`Content-Length: ${Buffer.byteLength(json, 'utf8')}\r\n\r\n${json}`);
  }

  private consume(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return;
      const header = this.buffer.subarray(0, headerEnd).toString('utf8');
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.buffer = this.buffer.subarray(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const bodyStart = headerEnd + 4;
      if (this.buffer.length < bodyStart + length) return;
      const body = this.buffer.subarray(bodyStart, bodyStart + length).toString('utf8');
      this.buffer = this.buffer.subarray(bodyStart + length);
      let message: DapMessage;
      try {
        message = JSON.parse(body) as DapMessage;
      } catch {
        continue;
      }
      this.dispatch(message);
    }
  }

  private dispatch(message: DapMessage): void {
    if (message.type === 'response' && message.request_seq !== undefined) {
      const pending = this.pending.get(message.request_seq);
      if (pending) {
        this.pending.delete(message.request_seq);
        clearTimeout(pending.timer);
        if (message.success === false) {
          pending.reject(new Error(message.message ?? `DAP request failed: ${message.command ?? ''}`));
        } else {
          pending.resolve(message.body);
        }
      }
      return;
    }
    for (const handler of this.eventHandlers) {
      try {
        handler(message);
      } catch {
        // listener errors must not break the protocol loop
      }
    }
  }

  private rejectAll(err: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(err);
    }
    this.pending.clear();
  }
}
