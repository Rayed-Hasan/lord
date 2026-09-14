// LORD IDE — Agent Session Manager
// Manages multiple concurrent agent sessions per workspace

import { generateId } from '@lord/core';
import type { AgentType, AgentSession, ProviderConfig } from '@lord/core';
import { createAgent, type BaseAgent } from '../agents/index.js';

interface ActiveSession {
  agent: BaseAgent;
  pinned: boolean;
  createdAt: number;
}

export class AgentSessionManager {
  private sessions = new Map<string, ActiveSession>();
  private providerConfig: ProviderConfig;
  private workspaceRoot?: string;

  constructor(providerConfig: ProviderConfig, workspaceRoot?: string) {
    this.providerConfig = providerConfig;
    if (workspaceRoot !== undefined) this.workspaceRoot = workspaceRoot;
  }

  /** Create a new agent session */
  createSession(type: AgentType): string {
    const id = generateId();
    const agent = createAgent(type, this.providerConfig, this.workspaceRoot);

    this.sessions.set(id, {
      agent,
      pinned: false,
      createdAt: Date.now(),
    });

    return id;
  }

  /** Get an agent instance by session ID */
  getAgent(sessionId: string): BaseAgent | undefined {
    return this.sessions.get(sessionId)?.agent;
  }

  /** Get session metadata */
  getSession(sessionId: string): AgentSession | undefined {
    return this.sessions.get(sessionId)?.agent.getSession();
  }

  /** List all active sessions */
  listSessions(): Array<AgentSession & { pinned: boolean }> {
    return Array.from(this.sessions.entries()).map(([, { agent, pinned }]) => ({
      ...agent.getSession(),
      pinned,
    }));
  }

  /** Pin a session (keeps it visible even when switching) */
  pinSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) session.pinned = true;
  }

  /** Close and remove a session */
  closeSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  /** Close all unpinned sessions */
  closeAllUnpinned(): void {
    for (const [id, session] of this.sessions.entries()) {
      if (!session.pinned) this.sessions.delete(id);
    }
  }

  /** Update the provider config (e.g. user switched API key) */
  updateProvider(config: ProviderConfig): void {
    this.providerConfig = config;
  }

  get sessionCount(): number {
    return this.sessions.size;
  }
}
