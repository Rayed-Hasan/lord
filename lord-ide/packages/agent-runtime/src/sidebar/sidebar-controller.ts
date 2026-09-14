// LORD IDE — Agent Sidebar Controller
// Orchestrates the sidebar state: active session, streaming, typing indicators

import { lordBus, EVENTS } from '@lord/core';
import type { AgentType, ProviderConfig } from '@lord/core';
import { AgentSessionManager } from './session-manager.js';
import type { StreamChunk } from '../providers/index.js';

export interface SidebarState {
  activeSessionId: string | null;
  isStreaming: boolean;
  streamingContent: string;
  error: string | null;
}

type SidebarStateListener = (state: SidebarState) => void;

export class AgentSidebarController {
  private manager: AgentSessionManager;
  private state: SidebarState = {
    activeSessionId: null,
    isStreaming: false,
    streamingContent: '',
    error: null,
  };
  private listeners = new Set<SidebarStateListener>();

  constructor(providerConfig: ProviderConfig, workspaceRoot?: string) {
    this.manager = new AgentSessionManager(providerConfig, workspaceRoot);
  }

  /** Subscribe to sidebar state changes */
  subscribe(listener: SidebarStateListener): () => void {
    this.listeners.add(listener);
    listener({ ...this.state });
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener({ ...this.state });
    }
  }

  /** Create a new session and make it active */
  newSession(type: AgentType): string {
    const id = this.manager.createSession(type);
    this.state.activeSessionId = id;
    this.state.error = null;
    this.notify();

    void lordBus.emit(EVENTS.AGENT_SESSION_START, { sessionId: id, agentType: type });
    return id;
  }

  /** Switch to an existing session */
  switchSession(sessionId: string): void {
    this.state.activeSessionId = sessionId;
    this.state.error = null;
    this.notify();
  }

  /** Close a session */
  closeSession(sessionId: string): void {
    this.manager.closeSession(sessionId);
    if (this.state.activeSessionId === sessionId) {
      const remaining = this.manager.listSessions();
      this.state.activeSessionId = remaining[remaining.length - 1]?.id ?? null;
    }
    this.notify();
  }

  /** Send a message to the active agent */
  async sendMessage(
    text: string,
    onChunk?: (chunk: StreamChunk) => void,
    contextFiles?: string[],
  ): Promise<string> {
    if (!this.state.activeSessionId) {
      this.state.activeSessionId = this.newSession('code');
    }

    const agent = this.manager.getAgent(this.state.activeSessionId);
    if (!agent) throw new Error('No active agent session');

    this.state.isStreaming = true;
    this.state.streamingContent = '';
    this.state.error = null;
    this.notify();

    void lordBus.emit(EVENTS.AGENT_MESSAGE, {
      role: 'user',
      content: text,
      sessionId: this.state.activeSessionId,
    });

    try {
      const response = await agent.chat(text, (chunk) => {
        this.state.streamingContent += chunk.delta;
        this.notify();
        onChunk?.(chunk);
      }, contextFiles);

      void lordBus.emit(EVENTS.AGENT_MESSAGE, {
        role: 'assistant',
        content: response,
        sessionId: this.state.activeSessionId,
      });

      return response;
    } catch (err) {
      this.state.error = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      this.state.isStreaming = false;
      this.state.streamingContent = '';
      this.notify();
    }
  }

  /** List all sessions */
  getSessions() {
    return this.manager.listSessions();
  }

  /** Get current sidebar state */
  getState(): SidebarState {
    return { ...this.state };
  }

  /** Update provider (e.g. user changed API key) */
  updateProvider(config: ProviderConfig): void {
    this.manager.updateProvider(config);
  }
}
