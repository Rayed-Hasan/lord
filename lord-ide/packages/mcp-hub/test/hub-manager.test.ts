import { describe, it, expect } from 'vitest';
import { MCP_CATALOG, getCatalogEntry, getCatalogByCategory, MCP_CATEGORIES } from '../src/registry/index.js';
import { MCPHubManager } from '../src/hub-manager.js';
import type { MCPServerConfig } from '@lord/core';

describe('MCP catalog', () => {
  it('contains a broad set of servers', () => {
    expect(MCP_CATALOG.length).toBeGreaterThanOrEqual(40);
  });

  it('has unique ids', () => {
    const ids = new Set(MCP_CATALOG.map((s) => s.id));
    expect(ids.size).toBe(MCP_CATALOG.length);
  });

  it('every entry has a command and args', () => {
    for (const entry of MCP_CATALOG) {
      expect(entry.command.length).toBeGreaterThan(0);
      expect(Array.isArray(entry.args)).toBe(true);
      expect(MCP_CATEGORIES).toContain(entry.category);
    }
  });

  it('zero-config servers declare no required env', () => {
    for (const entry of MCP_CATALOG.filter((e) => e.zeroConfig)) {
      expect(entry.requiredEnv, `${entry.id} should not require env`).toHaveLength(0);
    }
  });

  it('looks up entries by id and category', () => {
    expect(getCatalogEntry('filesystem')?.name).toBe('Filesystem');
    expect(getCatalogEntry('playwright')?.category).toBe('browser');
    expect(getCatalogByCategory('database').length).toBeGreaterThanOrEqual(5);
    expect(getCatalogEntry('does-not-exist')).toBeUndefined();
  });
});

describe('MCPHubManager', () => {
  it('lists catalog servers with stopped state', () => {
    const hub = new MCPHubManager();
    const status = hub.getStatus();
    expect(status.length).toBe(MCP_CATALOG.length);
    expect(status.every((s) => s.state === 'stopped')).toBe(true);
  });

  it('surfaces configured servers first', () => {
    const cfg: MCPServerConfig = {
      id: 'filesystem',
      name: 'Filesystem',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
      enabled: true,
      category: 'filesystem',
    };
    const hub = new MCPHubManager([cfg]);
    const status = hub.getStatus();
    expect(status[0]?.id).toBe('filesystem');
    expect(status.filter((s) => s.id === 'filesystem')).toHaveLength(1);
  });

  it('reports missing env instead of spawning', async () => {
    const hub = new MCPHubManager();
    await expect(hub.start('github')).rejects.toThrow(/Missing required env/);
    const status = hub.getStatus().find((s) => s.id === 'github');
    expect(status?.state).toBe('missing-env');
    expect(status?.missingEnv).toContain('GITHUB_PERSONAL_ACCESS_TOKEN');
  });

  it('rejects unknown servers', async () => {
    const hub = new MCPHubManager();
    await expect(hub.start('nope')).rejects.toThrow(/Unknown MCP server/);
  });

  it('isRunning is false for never-started servers', () => {
    const hub = new MCPHubManager();
    expect(hub.isRunning('filesystem')).toBe(false);
  });
});
