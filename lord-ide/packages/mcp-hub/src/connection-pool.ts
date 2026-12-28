// LORD IDE — MCP Connection Pool
// Reuses running MCP server processes across agent sessions and panels,
// with idle reaping and shared tool-discovery caching.

import type { MCPHubManager, MCPServerTool } from './hub-manager.js';

interface PoolEntry {
  refCount: number;
  lastUsed: number;
}

const IDLE_REAP_MS = 10 * 60 * 1000; // 10 minutes

export class MCPConnectionPool {
  private entries = new Map<string, PoolEntry>();
  private toolCache = new Map<string, { tools: MCPServerTool[]; cachedAt: number }>();
  private reaper: ReturnType<typeof setInterval> | null = null;

  constructor(private hub: MCPHubManager) {
    // Start the idle reaper
    this.reaper = setInterval(() => this.reapIdle(), 60_000);
    this.reaper.unref?.();
  }

  /** Acquire a connection — starts the server if not running */
  async acquire(id: string): Promise<boolean> {
    const entry = this.entries.get(id) ?? { refCount: 0, lastUsed: 0 };
    entry.refCount++;
    entry.lastUsed = Date.now();
    this.entries.set(id, entry);

    if (!this.hub.isRunning(id)) {
      await this.hub.start(id);
    }
    return true;
  }

  /** Release a connection — refcounted, stops nothing until idle reap */
  async release(id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.refCount = Math.max(0, entry.refCount - 1);
    entry.lastUsed = Date.now();
  }

  /** List tools for a pooled server (cached for 5 minutes) */
  async listTools(id: string): Promise<MCPServerTool[]> {
    const cached = this.toolCache.get(id);
    if (cached && Date.now() - cached.cachedAt < 5 * 60 * 1000) {
      return cached.tools;
    }
    await this.acquire(id);
    try {
      const tools = await this.hub.listTools(id);
      this.toolCache.set(id, { tools, cachedAt: Date.now() });
      return tools;
    } finally {
      await this.release(id);
    }
  }

  /** Call a tool on a pooled MCP server, acquiring/releasing automatically. */
  async callTool(
    id: string,
    toolName: string,
    args: Record<string, unknown> = {},
  ): Promise<unknown> {
    await this.acquire(id);
    try {
      return await this.hub.callTool(id, toolName, args);
    } finally {
      await this.release(id);
    }
  }

  /** Aggregate all tools across running servers, grouped by server id */
  async listAllTools(): Promise<Record<string, MCPServerTool[]>> {
    const running = this.hub
      .getStatus()
      .filter((s) => s.state === 'running')
      .map((s) => s.id);
    const out: Record<string, MCPServerTool[]> = {};
    await Promise.all(
      running.map(async (id) => {
        try {
          out[id] = await this.listTools(id);
        } catch {
          out[id] = [];
        }
      }),
    );
    return out;
  }

  /** Stop servers that nobody has used for a while */
  private reapIdle(): void {
    const now = Date.now();
    for (const [id, entry] of this.entries.entries()) {
      if (entry.refCount === 0 && now - entry.lastUsed > IDLE_REAP_MS) {
        this.entries.delete(id);
        this.toolCache.delete(id);
        void this.hub.stop(id);
      }
    }
  }

  dispose(): void {
    if (this.reaper) clearInterval(this.reaper);
    this.entries.clear();
    this.toolCache.clear();
  }
}
