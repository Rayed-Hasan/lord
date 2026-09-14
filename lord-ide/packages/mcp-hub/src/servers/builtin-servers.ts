// LORD IDE — Built-in server configurations ready to use
// These are enabled by default with no auth required

import type { MCPServerConfig } from '@lord/core';

/** The minimal set of servers enabled out-of-the-box for every workspace */
export const ALWAYS_ON_SERVERS: MCPServerConfig[] = [
  {
    id: 'lord-filesystem',
    name: '@modelcontextprotocol/server-filesystem',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
    category: 'filesystem',
    enabled: true,
  },
  {
    id: 'lord-git',
    name: '@modelcontextprotocol/server-git',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-git', '--repository', '.'],
    category: 'git',
    enabled: true,
  },
  {
    id: 'lord-memory',
    name: '@modelcontextprotocol/server-memory',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
    category: 'devtools',
    enabled: true,
  },
  {
    id: 'lord-fetch',
    name: '@modelcontextprotocol/server-fetch',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-fetch'],
    category: 'devtools',
    enabled: true,
  },
  {
    id: 'lord-sequential-thinking',
    name: '@modelcontextprotocol/server-sequential-thinking',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking'],
    category: 'devtools',
    enabled: true,
  },
  {
    id: 'lord-playwright',
    name: '@playwright/mcp',
    command: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
    category: 'browser',
    enabled: true,
  },
];
