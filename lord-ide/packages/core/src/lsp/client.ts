// LORD IDE — General Stdio Language Server Protocol (LSP) Client (@lord/core)
// Speaks Content-Length framed JSON-RPC 2.0 to pyright, rust-analyzer, gopls,
// clangd, and typescript-language-server.

import { execFile, spawn, type ChildProcess } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import { resolve } from 'path';
import {
  languageContribution,
  detectLanguageContribution,
  getLspInstallGuidance,
} from '../language-intelligence/contributions.js';
import type { LanguageContribution, ToolInstallGuidance } from '../language-intelligence/types.js';

export interface LspServerSpec {
  language: string;
  command: string;
  args: string[];
  initializationOptions?: Record<string, unknown>;
}

export type LspServerState = 'idle' | 'starting' | 'ready' | 'not-installed' | 'failed' | 'stopped';

export interface LspServerStatus {
  state: LspServerState;
  language: string;
  command: string;
  args: string[];
  restartCount: number;
  maxRestarts: number;
  lastError?: string;
  stderrTail?: string;
  installGuidance?: ToolInstallGuidance;
}

export interface LspDiagnostic {
  range: {
    start: { line: number; character: number };
    end: { line: number; character: number };
  };
  severity?: number;
  message: string;
  source?: string;
}

export const LSP_SERVERS: Record<string, LspServerSpec> = {
  python: { language: 'python', command: 'pyright-langserver', args: ['--stdio'] },
  rust: { language: 'rust', command: 'rust-analyzer', args: [] },
  go: { language: 'go', command: 'gopls', args: [] },
  cpp: { language: 'cpp', command: 'clangd', args: [] },
  c: { language: 'c', command: 'clangd', args: [] },
  typescript: { language: 'typescript', command: 'typescript-language-server', args: ['--stdio'] },
  javascript: { language: 'javascript', command: 'typescript-language-server', args: ['--stdio'] },
};

function specFromContribution(lang: LanguageContribution): LspServerSpec | null {
  if (!lang.lsp) return null;
  return {
    language: lang.id,
    command: lang.lsp.command,
    args: lang.lsp.args,
    ...(lang.lsp.initializationOptions ? { initializationOptions: lang.lsp.initializationOptions } : {}),
  };
}

export function resolveLspSpec(languageOrFile: string): LspServerSpec | null {
  const direct = LSP_SERVERS[languageOrFile];
  if (direct) return direct;
  const contribution = languageContribution(languageOrFile);
  return contribution ? specFromContribution(contribution) : null;
}

export function resolveLspSpecForFile(filePath: string): LspServerSpec | null {
  const contribution = detectLanguageContribution(filePath);
  return contribution ? specFromContribution(contribution) : null;
}

/**
 * Normalize an LSP document URI to a stable diagnostics key. Servers disagree
 * on URI casing/encoding (e.g. `file:///C%3A/...` vs `file:///c%3A/...`), so key
 * by resolved filesystem path instead of the raw URI string.
 */
function uriToKey(uri: string): string {
  try {
    const p = resolve(fileURLToPath(uri));
    return process.platform === 'win32' ? p.toLowerCase() : p;
  } catch {
    return uri;
  }
}

function fileToKey(filePath: string, workspaceRoot: string): string {
  const p = resolve(workspaceRoot, filePath);
  return process.platform === 'win32' ? p.toLowerCase() : p;
}

/** Encode a JSON-RPC 2.0 message with LSP Content-Length framing. */
export function encodeLspMessage(payload: unknown): string {
  const body = JSON.stringify(payload);
  const byteLen = Buffer.byteLength(body, 'utf8');
  return `Content-Length: ${byteLen}\r\n\r\n${body}`;
}

/** Parse one or more Content-Length framed LSP messages from a buffer. */
export function decodeLspBuffer(buffer: Buffer): { messages: Array<Record<string, unknown>>; rest: Buffer } {
  const messages: Array<Record<string, unknown>> = [];
  let offset = 0;

  while (offset < buffer.length) {
    const headerEnd = buffer.indexOf('\r\n\r\n', offset);
    if (headerEnd === -1) break;
    const header = buffer.slice(offset, headerEnd).toString('ascii');
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (!match) {
      offset = headerEnd + 4;
      continue;
    }
    const length = Number(match[1]);
    const bodyStart = headerEnd + 4;
    if (buffer.length < bodyStart + length) break;
    const body = buffer.slice(bodyStart, bodyStart + length).toString('utf8');
    try {
      messages.push(JSON.parse(body) as Record<string, unknown>);
    } catch {
      // skip malformed JSON frame
    }
    offset = bodyStart + length;
  }

  return { messages, rest: buffer.slice(offset) };
}

function isNotInstalledFailure(err?: unknown, exitCode?: number | null, stderr = ''): boolean {
  if (err && typeof err === 'object' && (err as NodeJS.ErrnoException).code === 'ENOENT') {
    return true;
  }
  const msg = `${err instanceof Error ? err.message : String(err ?? '')}\n${stderr}`.toLowerCase();
  if (exitCode === 127 || exitCode === 9009) return true;
  return (
    msg.includes('enoent') ||
    msg.includes('is not recognized as an internal or external command') ||
    msg.includes('command not found') ||
    msg.includes('no such file or directory')
  );
}

/** Live stdio LSP client for a single language server process. */
export class StdioLspClient {
  private proc: ChildProcess | null = null;
  private buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private diagnostics = new Map<string, LspDiagnostic[]>();
  private versions = new Map<string, number>();
  private openedDocs = new Set<string>();
  private disposing = false;
  public state: LspServerState = 'idle';
  public lastError?: string | undefined;
  public stderrTail = '';

  constructor(
    public readonly spec: LspServerSpec,
    public readonly workspaceRoot: string,
    private readonly onStateChange?: (state: LspServerState, error?: string) => void,
  ) {}

  private setState(next: LspServerState, error?: string): void {
    this.state = next;
    if (error !== undefined) this.lastError = error;
    this.onStateChange?.(next, error);
  }

  public async start(): Promise<void> {
    if (this.proc && this.state === 'ready') return;
    this.disposing = false;
    delete this.lastError;
    this.stderrTail = '';
    this.setState('starting');

    const proc = spawn(this.spec.command, this.spec.args, {
      cwd: this.workspaceRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    this.proc = proc;

    proc.stdin?.on('error', () => {
      // Ignore EPIPE when a server exits mid-write; close/error handlers transition state.
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      this.stderrTail = (this.stderrTail + chunk.toString()).slice(-8000);
    });

    proc.stdout?.on('data', (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      const { messages, rest } = decodeLspBuffer(this.buffer);
      this.buffer = rest;
      for (const msg of messages) {
        this.handleMessage(msg);
      }
    });

    await new Promise<void>((resolveSpawn, rejectSpawn) => {
      let settled = false;
      const onErr = (err: Error) => {
        if (settled) return;
        settled = true;
        const missing = isNotInstalledFailure(err, null, this.stderrTail);
        const msg = missing
          ? `Language server "${this.spec.command}" is not installed or not on PATH`
          : err.message;
        this.setState(missing ? 'not-installed' : 'failed', msg);
        rejectSpawn(new Error(msg));
      };
      const onClose = (code: number | null) => {
        if (settled) return;
        settled = true;
        const missing = isNotInstalledFailure(undefined, code, this.stderrTail);
        const msg = missing
          ? `Language server "${this.spec.command}" is not installed or not on PATH`
          : `Language server "${this.spec.command}" exited during startup (code ${code ?? 'null'})`;
        this.setState(missing ? 'not-installed' : 'failed', msg);
        rejectSpawn(new Error(msg));
      };
      proc.once('error', onErr);
      proc.once('close', onClose);
      proc.stdout?.once('readable', () => {
        if (settled) return;
        settled = true;
        proc.off('error', onErr);
        proc.off('close', onClose);
        resolveSpawn();
      });
      setTimeout(() => {
        if (settled) return;
        settled = true;
        proc.off('error', onErr);
        proc.off('close', onClose);
        if (proc.exitCode === null) resolveSpawn();
      }, 150);
    });

    proc.on('error', (err) => {
      const missing = isNotInstalledFailure(err, null, this.stderrTail);
      this.setState(missing ? 'not-installed' : 'failed', err.message);
      this.rejectAll(err);
    });

    proc.on('close', (code) => {
      this.proc = null;
      this.openedDocs.clear();
      this.versions.clear();
      if (this.disposing) {
        this.setState('stopped');
        this.rejectAll(new Error('LSP server stopped'));
        return;
      }
      const missing = isNotInstalledFailure(undefined, code, this.stderrTail);
      const msg = missing
        ? `Language server "${this.spec.command}" is not installed or not on PATH`
        : `Language server "${this.spec.command}" crashed or exited unexpectedly (code ${code ?? 'null'})`;
      this.setState(missing ? 'not-installed' : 'failed', msg);
      this.rejectAll(new Error(msg));
    });

    const rootUri = pathToFileURL(resolve(this.workspaceRoot)).toString();
    // Node-based servers (yaml-language-server, PSES) can take >10s to answer
    // initialize on cold start, so allow a generous window here.
    try {
      await this.request(
        'initialize',
        {
          processId: process.pid,
          rootUri,
          capabilities: {
            textDocument: {
              publishDiagnostics: {},
              completion: { completionItem: { snippetSupport: true } },
              hover: { contentFormat: ['markdown', 'plaintext'] },
            },
          },
          ...(this.spec.initializationOptions
            ? { initializationOptions: this.spec.initializationOptions }
            : {}),
        },
        30_000,
      );
      this.notify('initialized', {});
      this.setState('ready');
    } catch (err) {
      if (this.state === 'starting') {
        const msg = err instanceof Error ? err.message : String(err);
        this.setState('failed', msg);
      }
      throw err;
    }
  }

  private rejectAll(err: Error): void {
    for (const entry of this.pending.values()) {
      entry.reject(err);
    }
    this.pending.clear();
  }

  private handleMessage(msg: Record<string, unknown>): void {
    if (typeof msg['id'] === 'number' && this.pending.has(msg['id'])) {
      const entry = this.pending.get(msg['id'])!;
      this.pending.delete(msg['id']);
      if (msg['error']) {
        const errObj = msg['error'] as { message?: string };
        entry.reject(new Error(errObj.message ?? 'LSP error'));
      } else {
        entry.resolve(msg['result']);
      }
      return;
    }

    if (msg['method'] === 'textDocument/publishDiagnostics') {
      const params = (msg['params'] ?? {}) as { uri?: string; diagnostics?: LspDiagnostic[] };
      if (params.uri) {
        this.diagnostics.set(uriToKey(params.uri), params.diagnostics ?? []);
      }
    }
  }

  private sendRaw(payload: unknown): void {
    if (!this.proc?.stdin || this.proc.stdin.destroyed) {
      throw new Error(`LSP server ${this.spec.command} is not running`);
    }
    this.proc.stdin.write(encodeLspMessage(payload));
  }

  public request(method: string, params: unknown, timeoutMs = 10_000, signal?: AbortSignal): Promise<unknown> {
    if (signal?.aborted) {
      return Promise.reject(new Error(`LSP request '${method}' cancelled`));
    }
    const id = this.nextId++;
    return new Promise((resolveReq, rejectReq) => {
      const cancelRemote = () => {
        try {
          this.notify('$/cancelRequest', { id });
        } catch {
          // server may already be dead
        }
      };

      const onAbort = () => {
        if (!this.pending.delete(id)) return;
        clearTimeout(timer);
        cancelRemote();
        rejectReq(new Error(`LSP request '${method}' cancelled`));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const timer = setTimeout(() => {
        if (!this.pending.delete(id)) return;
        signal?.removeEventListener('abort', onAbort);
        cancelRemote();
        rejectReq(new Error(`LSP request '${method}' timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          resolveReq(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          rejectReq(e);
        },
      });
      try {
        this.sendRaw({ jsonrpc: '2.0', id, method, params });
      } catch (err) {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.pending.delete(id);
        rejectReq(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  public notify(method: string, params: unknown): void {
    this.sendRaw({ jsonrpc: '2.0', method, params });
  }

  public didOpen(filePath: string, content: string): string {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    this.openedDocs.add(uri);
    this.versions.set(uri, 1);
    this.notify('textDocument/didOpen', {
      textDocument: { uri, languageId: this.spec.language, version: 1, text: content },
    });
    return uri;
  }

  public didChange(filePath: string, content: string): string {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    if (!this.openedDocs.has(uri)) {
      return this.didOpen(filePath, content);
    }
    const version = (this.versions.get(uri) ?? 1) + 1;
    this.versions.set(uri, version);
    this.notify('textDocument/didChange', {
      textDocument: { uri, version },
      contentChanges: [{ text: content }],
    });
    return uri;
  }

  public didClose(filePath: string): string {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    if (this.openedDocs.has(uri)) {
      this.openedDocs.delete(uri);
      this.versions.delete(uri);
      this.diagnostics.delete(fileToKey(filePath, this.workspaceRoot));
      try {
        this.notify('textDocument/didClose', { textDocument: { uri } });
      } catch {
        // server may already be stopped
      }
    }
    return uri;
  }

  public getDiagnostics(filePath: string): LspDiagnostic[] {
    return this.diagnostics.get(fileToKey(filePath, this.workspaceRoot)) ?? [];
  }

  public async hover(filePath: string, line: number, character: number, signal?: AbortSignal): Promise<unknown> {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    return this.request('textDocument/hover', { textDocument: { uri }, position: { line, character } }, 10_000, signal);
  }

  public async completion(filePath: string, line: number, character: number, signal?: AbortSignal): Promise<unknown> {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    return this.request('textDocument/completion', { textDocument: { uri }, position: { line, character } }, 10_000, signal);
  }

  public async definition(filePath: string, line: number, character: number, signal?: AbortSignal): Promise<unknown> {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    return this.request('textDocument/definition', { textDocument: { uri }, position: { line, character } }, 10_000, signal);
  }

  public dispose(): void {
    this.disposing = true;
    const proc = this.proc;
    this.proc = null;
    if (proc?.pid && process.platform === 'win32') {
      execFile('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true }, () => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      });
    } else {
      try {
        proc?.kill();
      } catch {
        // ignore
      }
    }
    this.openedDocs.clear();
    this.versions.clear();
    this.setState('stopped');
    this.rejectAll(new Error('LSP server stopped'));
  }
}

/** Manages pooled LSP clients per (language, workspaceRoot) with explicit states and bounded restarts. */
export class LspManager {
  private clients = new Map<string, StdioLspClient>();
  private statuses = new Map<string, LspServerStatus>();
  private restartCounts = new Map<string, number>();
  private readonly maxRestarts: number;

  constructor(options: { maxRestarts?: number } = {}) {
    this.maxRestarts = options.maxRestarts ?? 2;
  }

  public getStatus(languageOrFile: string, workspaceRoot: string): LspServerStatus | null {
    const spec = resolveLspSpec(languageOrFile) ?? resolveLspSpecForFile(languageOrFile);
    if (!spec) return null;
    const key = `${spec.language}:${resolve(workspaceRoot)}`;
    const existing = this.statuses.get(key);
    if (existing) return { ...existing };
    const guidance = getLspInstallGuidance(spec.language);
    return {
      state: 'idle',
      language: spec.language,
      command: spec.command,
      args: spec.args,
      restartCount: this.restartCounts.get(key) ?? 0,
      maxRestarts: this.maxRestarts,
      ...(guidance ? { installGuidance: guidance } : {}),
    };
  }

  public async getClient(language: string, workspaceRoot: string): Promise<StdioLspClient | null> {
    const spec = resolveLspSpec(language);
    if (!spec) return null;
    return this.ensureClient(spec, workspaceRoot);
  }

  /** Resolve a client by file path so extensions/filenames pick the right server. */
  public async getClientForFile(filePath: string, workspaceRoot: string): Promise<StdioLspClient | null> {
    const spec = resolveLspSpecForFile(filePath);
    if (!spec) return null;
    return this.ensureClient(spec, workspaceRoot);
  }

  private async ensureClient(spec: LspServerSpec, workspaceRoot: string): Promise<StdioLspClient | null> {
    const key = `${spec.language}:${resolve(workspaceRoot)}`;
    const existing = this.clients.get(key);
    if (existing && existing.state === 'ready') return existing;

    const currentStatus = this.statuses.get(key);
    if (currentStatus?.state === 'not-installed') {
      return null;
    }

    const guidance = getLspInstallGuidance(spec.language);
    const count = this.restartCounts.get(key) ?? 0;
    if (existing && (existing.state === 'failed' || existing.state === 'stopped')) {
      if (count >= this.maxRestarts) {
        this.statuses.set(key, {
          state: 'failed',
          language: spec.language,
          command: spec.command,
          args: spec.args,
          restartCount: count,
          maxRestarts: this.maxRestarts,
          lastError: `Restart limit reached (${this.maxRestarts}): ${existing.lastError ?? 'server crashed'}`,
          stderrTail: existing.stderrTail,
          ...(guidance ? { installGuidance: guidance } : {}),
        });
        return null;
      }
      this.restartCounts.set(key, count + 1);
      existing.dispose();
      this.clients.delete(key);
    }

    const updateStatus = (state: LspServerState, error?: string) => {
      const prev = this.statuses.get(key);
      this.statuses.set(key, {
        state,
        language: spec.language,
        command: spec.command,
        args: spec.args,
        restartCount: this.restartCounts.get(key) ?? 0,
        maxRestarts: this.maxRestarts,
        ...(error !== undefined ? { lastError: error } : prev?.lastError ? { lastError: prev.lastError } : {}),
        ...(client.stderrTail ? { stderrTail: client.stderrTail } : {}),
        ...(guidance ? { installGuidance: guidance } : {}),
      });
    };

    const client = new StdioLspClient(spec, workspaceRoot, updateStatus);
    this.clients.set(key, client);
    updateStatus('starting');
    try {
      await client.start();
      updateStatus('ready');
      return client;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (client.state !== 'not-installed') {
        updateStatus('failed', msg);
      }
      client.dispose();
      this.clients.delete(key);
      return null;
    }
  }

  /** Restart a failed or not-installed client for a workspace root (resets restart budget). */
  public async restart(languageOrFile: string, workspaceRoot: string): Promise<StdioLspClient | null> {
    const spec = resolveLspSpec(languageOrFile) ?? resolveLspSpecForFile(languageOrFile);
    if (!spec) return null;
    const key = `${spec.language}:${resolve(workspaceRoot)}`;
    const existing = this.clients.get(key);
    if (existing) {
      existing.dispose();
      this.clients.delete(key);
    }
    this.restartCounts.set(key, 0);
    this.statuses.delete(key);
    return this.ensureClient(spec, workspaceRoot);
  }

  public disposeAll(): void {
    for (const c of this.clients.values()) c.dispose();
    this.clients.clear();
    this.statuses.clear();
    this.restartCounts.clear();
  }
}
