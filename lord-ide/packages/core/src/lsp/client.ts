// LORD IDE — General Stdio Language Server Protocol (LSP) Client (@lord/core)
// Speaks Content-Length framed JSON-RPC 2.0 to pyright, rust-analyzer, gopls,
// clangd, and typescript-language-server.

import { spawn, type ChildProcess } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import { resolve } from 'path';
import { languageContribution, detectLanguageContribution } from '../language-intelligence/contributions.js';
import type { LanguageContribution } from '../language-intelligence/types.js';

export interface LspServerSpec {
  language: string;
  command: string;
  args: string[];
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

/** Live stdio LSP client for a single language server process. */
export class StdioLspClient {
  private proc: ChildProcess | null = null;
  private buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private diagnostics = new Map<string, LspDiagnostic[]>();
  private versions = new Map<string, number>();
  private initialized = false;

  constructor(
    public readonly spec: LspServerSpec,
    public readonly workspaceRoot: string,
  ) {}

  public async start(): Promise<void> {
    if (this.proc && this.initialized) return;

    this.proc = spawn(this.spec.command, this.spec.args, {
      cwd: this.workspaceRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      windowsHide: true,
    });

    await new Promise<void>((resolveSpawn, rejectSpawn) => {
      const proc = this.proc!;
      const onErr = (err: Error) => rejectSpawn(err);
      proc.once('error', onErr);
      proc.stdout?.once('readable', () => {
        proc.off('error', onErr);
        resolveSpawn();
      });
      // Give fast-spawning servers a tick if stdout isn't immediately readable
      setTimeout(() => {
        proc.off('error', onErr);
        if (proc.exitCode === null) resolveSpawn();
      }, 150);
    });

    this.proc.stdout?.on('data', (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      const { messages, rest } = decodeLspBuffer(this.buffer);
      this.buffer = rest;
      for (const msg of messages) {
        this.handleMessage(msg);
      }
    });

    const rootUri = pathToFileURL(resolve(this.workspaceRoot)).toString();
    // Node-based servers (yaml-language-server, PSES) can take >10s to answer
    // initialize on cold start, so allow a generous window here.
    await this.request('initialize', {
      processId: process.pid,
      rootUri,
      capabilities: {
        textDocument: {
          publishDiagnostics: {},
          completion: { completionItem: { snippetSupport: true } },
          hover: { contentFormat: ['markdown', 'plaintext'] },
        },
      },
    }, 30_000);
    this.notify('initialized', {});
    this.initialized = true;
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
    if (!this.proc?.stdin) throw new Error(`LSP server ${this.spec.command} is not running`);
    this.proc.stdin.write(encodeLspMessage(payload));
  }

  public request(method: string, params: unknown, timeoutMs = 10_000): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolveReq, rejectReq) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rejectReq(new Error(`LSP request '${method}' timed out`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolveReq(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          rejectReq(e);
        },
      });
      this.sendRaw({ jsonrpc: '2.0', id, method, params });
    });
  }

  public notify(method: string, params: unknown): void {
    this.sendRaw({ jsonrpc: '2.0', method, params });
  }

  public didOpen(filePath: string, content: string): string {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    this.versions.set(uri, 1);
    this.notify('textDocument/didOpen', {
      textDocument: { uri, languageId: this.spec.language, version: 1, text: content },
    });
    return uri;
  }

  public didChange(filePath: string, content: string): string {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    const version = (this.versions.get(uri) ?? 1) + 1;
    this.versions.set(uri, version);
    this.notify('textDocument/didChange', {
      textDocument: { uri, version },
      contentChanges: [{ text: content }],
    });
    return uri;
  }

  public getDiagnostics(filePath: string): LspDiagnostic[] {
    return this.diagnostics.get(fileToKey(filePath, this.workspaceRoot)) ?? [];
  }

  public async hover(filePath: string, line: number, character: number): Promise<unknown> {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    return this.request('textDocument/hover', { textDocument: { uri }, position: { line, character } });
  }

  public async completion(filePath: string, line: number, character: number): Promise<unknown> {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    return this.request('textDocument/completion', { textDocument: { uri }, position: { line, character } });
  }

  public async definition(filePath: string, line: number, character: number): Promise<unknown> {
    const uri = pathToFileURL(resolve(this.workspaceRoot, filePath)).toString();
    return this.request('textDocument/definition', { textDocument: { uri }, position: { line, character } });
  }

  public dispose(): void {
    this.proc?.kill();
    this.proc = null;
    this.initialized = false;
    this.pending.clear();
  }
}

/** Manages pooled LSP clients per (language, workspaceRoot). */
export class LspManager {
  private clients = new Map<string, StdioLspClient>();
  private restartCounts = new Map<string, number>();
  private readonly maxRestarts: number;

  constructor(options: { maxRestarts?: number } = {}) {
    this.maxRestarts = options.maxRestarts ?? 2;
  }

  public async getClient(language: string, workspaceRoot: string): Promise<StdioLspClient | null> {
    const spec = resolveLspSpec(language);
    if (!spec) return null;
    const key = `${spec.language}:${resolve(workspaceRoot)}`;
    const existing = this.clients.get(key);
    if (existing) return existing;

    const client = new StdioLspClient(spec, workspaceRoot);
    try {
      await client.start();
      this.clients.set(key, client);
      return client;
    } catch {
      client.dispose();
      return null;
    }
  }

  /** Resolve a client by file path so extensions/filenames pick the right server. */
  public async getClientForFile(filePath: string, workspaceRoot: string): Promise<StdioLspClient | null> {
    const spec = resolveLspSpecForFile(filePath);
    if (!spec) return null;
    const key = `${spec.language}:${resolve(workspaceRoot)}`;
    const existing = this.clients.get(key);
    if (existing) return existing;

    const count = this.restartCounts.get(key) ?? 0;
    if (count >= this.maxRestarts) return null;
    this.restartCounts.set(key, count + 1);

    const client = new StdioLspClient(spec, workspaceRoot);
    try {
      await client.start();
      this.clients.set(key, client);
      return client;
    } catch {
      client.dispose();
      return null;
    }
  }

  /** Restart a failed client for a workspace root (bounded by maxRestarts). */
  public async restart(language: string, workspaceRoot: string): Promise<StdioLspClient | null> {
    const spec = resolveLspSpec(language);
    if (!spec) return null;
    const key = `${spec.language}:${resolve(workspaceRoot)}`;
    const existing = this.clients.get(key);
    if (existing) {
      existing.dispose();
      this.clients.delete(key);
    }
    return this.getClient(language, workspaceRoot);
  }

  public disposeAll(): void {
    for (const c of this.clients.values()) c.dispose();
    this.clients.clear();
    this.restartCounts.clear();
  }
}
