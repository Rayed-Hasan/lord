// LORD IDE — MCP Hub Manager
// Manages the lifecycle of MCP servers: launch, connect, list, health-check.

import { spawn, type ChildProcess } from 'child_process';
import { lordBus, EVENTS, errorMessage } from '@lord/core';
import type { MCPServerConfig, MCPCategory } from '@lord/core';
import {
  MCP_CATALOG,
  getCatalogEntry,
  type MCPServerCatalogEntry,
} from './registry/index.js';

export type MCPServerState = 'stopped' | 'starting' | 'running' | 'error' | 'missing-env';

export interface MCPServerStatus {
  id: string;
  name: string;
  category: MCPCategory;
  description: string;
  state: MCPServerState;
  pid?: number;
  error?: string;
  missingEnv?: string[];
  docsUrl: string;
  zeroConfig: boolean;
}

export interface MCPServerTool {
  name: string;
  description?: string;
}

const START_TIMEOUT_MS = 30_000;

export class MCPHubManager {
  private processes = new Map<string, ChildProcess>();
  private states = new Map<string, MCPServerState>();
  private errors = new Map<string, string>();
  private missingEnv = new Map<string, string[]>();

  constructor(private servers: MCPServerConfig[] = []) {
    for (const s of servers) {
      this.states.set(s.id, 'stopped');
    }
  }

  /** Register/replace a server config (from user settings) */
  upsertServer(config: MCPServerConfig): void {
    const idx = this.servers.findIndex((s) => s.id === config.id);
    if (idx >= 0) this.servers[idx] = config;
    else this.servers.push(config);
    this.states.set(config.id, 'stopped');
  }

  removeServer(id: string): void {
    void this.stop(id);
    this.servers = this.servers.filter((s) => s.id !== id);
    this.states.delete(id);
    this.errors.delete(id);
    this.missingEnv.delete(id);
  }

  listServers(): MCPServerConfig[] {
    return [...this.servers];
  }

  /** Full status for the MCP Hub panel */
  getStatus(): MCPServerStatus[] {
    const rows: MCPServerStatus[] = [];
    const seen = new Set<string>();

    for (const cfg of this.servers) {
      seen.add(cfg.id);
      const entry = getCatalogEntry(cfg.id);
      const row: MCPServerStatus = {
        id: cfg.id,
        name: entry?.name ?? cfg.name,
        category: cfg.category,
        description: entry?.description ?? cfg.name,
        state: this.states.get(cfg.id) ?? 'stopped',
        docsUrl: entry?.docsUrl ?? '',
        zeroConfig: entry?.zeroConfig ?? false,
      };
      const proc = this.processes.get(cfg.id);
      if (proc?.pid !== undefined) row.pid = proc.pid;
      const err = this.errors.get(cfg.id);
      if (err !== undefined) row.error = err;
      const missing = this.missingEnv.get(cfg.id);
      if (missing !== undefined) row.missingEnv = missing;
      rows.push(row);
    }

    // Also surface catalog entries not yet configured
    for (const entry of MCP_CATALOG) {
      if (seen.has(entry.id)) continue;
      const row: MCPServerStatus = {
        id: entry.id,
        name: entry.name,
        category: entry.category,
        description: entry.description,
        state: this.states.get(entry.id) ?? 'stopped',
        docsUrl: entry.docsUrl,
        zeroConfig: entry.zeroConfig,
      };
      const err = this.errors.get(entry.id);
      if (err !== undefined) row.error = err;
      const missing = this.missingEnv.get(entry.id);
      if (missing !== undefined) row.missingEnv = missing;
      rows.push(row);
    }
    return rows;
  }

  /** Start an MCP server by catalog/config id */
  async start(id: string): Promise<MCPServerStatus> {
    const cfg = this.servers.find((s) => s.id === id);
    const entry = getCatalogEntry(id);
    if (!cfg && !entry) throw new Error(`Unknown MCP server: ${id}`);

    const command = cfg?.command ?? entry!.command;
    const args = cfg?.args ?? entry!.args;
    const baseEnv = cfg?.env ?? entry!.env ?? {};
    const requiredEnv = entry?.requiredEnv ?? [];

    // Env resolution: user config first, then process env, then fail politely
    const missing: string[] = [];
    const env: Record<string, string> = {};
    for (const [key, val] of Object.entries(baseEnv)) {
      env[key] = val || process.env[key] || '';
    }
    for (const key of requiredEnv) {
      if (!env[key]) missing.push(key);
    }
    if (missing.length > 0) {
      this.states.set(id, 'missing-env');
      this.missingEnv.set(id, missing);
      const err = `Missing required env vars for ${id}: ${missing.join(', ')}`;
      this.errors.set(id, err);
      throw new Error(err);
    }

    this.states.set(id, 'starting');
    this.errors.delete(id);

    try {
      const child = spawn(command, args, {
        env: { ...process.env, ...env },
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32', // npx/uvx need shell resolution on Windows
        windowsHide: true,
      });

      const started = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`MCP server ${id} failed to start within ${START_TIMEOUT_MS / 1000}s`)),
          START_TIMEOUT_MS,
        );
        child.once('spawn', () => { clearTimeout(timer); resolve(); });
        child.once('error', (e) => { clearTimeout(timer); reject(e); });
      });

      child.stderr?.on('data', (d: Buffer) => {
        // Most MCP servers log to stderr; treat as diagnostics, not fatal
        lordBus.emit(EVENTS.MCP_SERVER_CONNECT, { id, log: d.toString() }).catch(() => {});
      });

      await started;

      this.processes.set(id, child);
      this.states.set(id, 'running');
      this.missingEnv.delete(id);
      void lordBus.emit(EVENTS.MCP_SERVER_CONNECT, { id, pid: child.pid });

      child.once('exit', (code) => {
        if (this.processes.get(id) === child) {
          this.processes.delete(id);
          this.states.set(id, 'stopped');
          void lordBus.emit(EVENTS.MCP_SERVER_DISCONNECT, { id, code });
        }
      });

      return this.getStatus().find((s) => s.id === id)!;
    } catch (err) {
      this.states.set(id, 'error');
      this.errors.set(id, errorMessage(err));
      throw err;
    }
  }

  /** Stop a running server */
  async stop(id: string): Promise<void> {
    const child = this.processes.get(id);
    if (child) {
      this.processes.delete(id);
      const stopped = new Promise<void>((resolve) => {
        child.once('exit', () => resolve());
        setTimeout(resolve, 3000);
      });
      child.kill();
      await stopped;
    }
    this.states.set(id, 'stopped');
  }

  /** Stop all servers (called on IDE shutdown) */
  async stopAll(): Promise<void> {
    await Promise.all([...this.processes.keys()].map((id) => this.stop(id)));
  }

  /** Check whether a server process is alive */
  isRunning(id: string): boolean {
    const child = this.processes.get(id);
    return !!child && child.exitCode === null && !child.killed;
  }

  /**
   * List tools exposed by a running server.
   * Speaks the MCP stdio JSON-RPC handshake directly — no SDK needed.
   */
  async listTools(id: string): Promise<MCPServerTool[]> {
    const child = this.processes.get(id);
    if (!child || !child.stdin || !child.stdout) {
      throw new Error(`MCP server ${id} is not running`);
    }

    return new Promise<MCPServerTool[]>((resolve, reject) => {
      let buffer = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) { settled = true; reject(new Error(`Tool discovery timed out for ${id}`)); }
      }, 10_000);

      const onData = (d: Buffer) => {
        buffer += d.toString();
        let idx: number;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line) as {
              id?: number;
              result?: { tools?: Array<{ name: string; description?: string }> };
              error?: { message: string };
            };
            if (msg.id === 2) {
              settled = true;
              clearTimeout(timer);
              child.stdout?.off('data', onData);
              if (msg.error) reject(new Error(msg.error.message));
              else resolve(msg.result?.tools ?? []);
            }
          } catch { /* partial line */ }
        }
      };

      const stdout = child.stdout;
      const stdin = child.stdin;
      if (!stdout || !stdin) {
        throw new Error(`MCP server ${id} has no stdio streams`);
      }
      stdout.on('data', onData);

      const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'lord-ide', version: '0.1.0' } } };
      const listReq = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };
      stdin.write(JSON.stringify(init) + '\n');
      stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
      stdin.write(JSON.stringify(listReq) + '\n');
    });
  }

  /**
   * Call a tool on a running MCP server over stdio JSON-RPC (`tools/call`).
   */
  async callTool(
    id: string,
    toolName: string,
    args: Record<string, unknown> = {},
  ): Promise<unknown> {
    const child = this.processes.get(id);
    if (!child || !child.stdin || !child.stdout) {
      throw new Error(`MCP server ${id} is not running`);
    }

    const reqId = Date.now() + Math.floor(Math.random() * 1000);
    return new Promise<unknown>((resolve, reject) => {
      let buffer = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          child.stdout?.off('data', onData);
          reject(new Error(`Tool call '${toolName}' timed out for ${id}`));
        }
      }, 20_000);

      const onData = (d: Buffer) => {
        buffer += d.toString();
        let idx: number;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line) as {
              id?: number;
              result?: unknown;
              error?: { message: string };
            };
            if (msg.id === reqId) {
              settled = true;
              clearTimeout(timer);
              child.stdout?.off('data', onData);
              if (msg.error) reject(new Error(msg.error.message));
              else resolve(msg.result);
            }
          } catch {
            /* partial line */
          }
        }
      };

      const stdout = child.stdout;
      const stdin = child.stdin;
      if (!stdout || !stdin) {
        clearTimeout(timer);
        reject(new Error(`MCP server ${id} has no stdio streams`));
        return;
      }
      stdout.on('data', onData);
      const rpc = {
        jsonrpc: '2.0',
        id: reqId,
        method: 'tools/call',
        params: { name: toolName, arguments: args },
      };
      stdin.write(JSON.stringify(rpc) + '\n');
    });
  }

  /** Catalog accessors for the UI */
  getCatalog(): MCPServerCatalogEntry[] {
    return MCP_CATALOG;
  }

  getCatalogEntry(id: string): MCPServerCatalogEntry | undefined {
    return getCatalogEntry(id);
  }
}
