// LORD IDE — Electron Preload Script
// Exposes a safe, contextIsolation-compatible bridge between renderer and main.

import { contextBridge, ipcRenderer } from 'electron';

const lordAPI = {
  getPlatform: (): Promise<string> => ipcRenderer.invoke('lord:get-platform'),
  getVersion: (): Promise<string> => ipcRenderer.invoke('lord:get-version'),
  telemetryGet: (): Promise<unknown> => ipcRenderer.invoke('lord:telemetry:get'),
  sessionSave: (payload: unknown): Promise<{ ok: boolean }> => ipcRenderer.invoke('lord:session:save', payload),
  sessionLoad: (): Promise<unknown> => ipcRenderer.invoke('lord:session:load'),
  lifecycleApprovalProof: (payload: {
    root?: string;
    runId: string;
    approvalId: string;
    decision: 'approved' | 'denied';
    principal: string;
    toolId: string;
    environment: string;
  }): Promise<{ ok: boolean; cancelled?: boolean; error?: string; proof?: unknown }> =>
    ipcRenderer.invoke('lord:lifecycle:approval-proof', payload),
  workspaceGet: (): Promise<string> => ipcRenderer.invoke('lord:workspace:get'),
  workspaceOpenFolder: (): Promise<string | null> => ipcRenderer.invoke('lord:workspace:open-folder'),
  nativeEditorOpen: (): Promise<void> => ipcRenderer.invoke('lord:native-editor:open'),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('lord:open-external', url),

  // Agent runtime
  agentCreateSession: (agentType: string, provider?: string): Promise<{ id: string }> =>
    ipcRenderer.invoke('lord:agent:create-session', agentType, provider),
  agentSkills: (): Promise<Array<{ id: string; name: string; description: string; tags: string[] }>> =>
    ipcRenderer.invoke('lord:agent:skills'),
  agentSend: (payload: { sessionId: string; message: string; skill?: string }): Promise<unknown> =>
    ipcRenderer.invoke('lord:agent:send', payload),
  onAgentDelta: (cb: (payload: { sessionId: string; delta: string }) => void) => {
    const listener = (_e: unknown, payload: { sessionId: string; delta: string }) => cb(payload);
    ipcRenderer.on('lord:agent:delta', listener);
    return () => ipcRenderer.removeListener('lord:agent:delta', listener);
  },

  // Public APIs
  apisSearch: (query: string, category?: string): Promise<unknown> =>
    ipcRenderer.invoke('lord:apis:search', query, category),

  // MCP hub
  mcpStatus: (): Promise<unknown> => ipcRenderer.invoke('lord:mcp:status'),
  mcpStart: (id: string): Promise<unknown> => ipcRenderer.invoke('lord:mcp:start', id),
  mcpStop: (id: string): Promise<unknown> => ipcRenderer.invoke('lord:mcp:stop', id),

  // Terminal
  terminalRun: (payload: { command: string; args?: string[]; cwd?: string; timeoutMs?: number }): Promise<unknown> =>
    ipcRenderer.invoke('lord:terminal:run', payload),
  terminalClawPath: (): Promise<string> => ipcRenderer.invoke('lord:terminal:claw-path'),

  // DevOps & Testing
  devopsRun: (payload: { tool: string; action: string; cwd?: string; params?: Record<string, unknown> }): Promise<unknown> =>
    ipcRenderer.invoke('lord:devops:run', payload),
  hereticRun: (payload: { action: string; cwd?: string; params?: Record<string, unknown> }): Promise<unknown> =>
    ipcRenderer.invoke('lord:heretic:run', payload),
  testingRun: (payload: { framework: 'playwright' | 'selenium' | 'testcontainers'; cwd?: string; action?: string; options?: Record<string, unknown> }): Promise<unknown> =>
    ipcRenderer.invoke('lord:testing:run', payload),
  onTerminalOutput: (cb: (data: string) => void) => {
    const listener = (_e: unknown, data: string) => cb(data);
    ipcRenderer.on('lord:terminal:output', listener);
    return () => ipcRenderer.removeListener('lord:terminal:output', listener);
  },

  // Listen for menu-triggered events
  onOpenAgentSidebar: (cb: () => void) => {
    ipcRenderer.on('lord:open-agent-sidebar', cb);
    return () => ipcRenderer.removeListener('lord:open-agent-sidebar', cb);
  },
  onNewAgentSession: (cb: () => void) => {
    ipcRenderer.on('lord:new-agent-session', cb);
    return () => ipcRenderer.removeListener('lord:new-agent-session', cb);
  },
  onOpenMCPHub: (cb: () => void) => {
    ipcRenderer.on('lord:open-mcp-hub', cb);
    return () => ipcRenderer.removeListener('lord:open-mcp-hub', cb);
  },
};

contextBridge.exposeInMainWorld('lord', lordAPI);

export type LordAPI = typeof lordAPI;
