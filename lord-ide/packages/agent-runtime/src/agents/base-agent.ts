// LORD IDE — Base Agent class

import { generateId } from '@lord/core';
import type { AgentMessage, AgentSession, AgentType, ProviderConfig } from '@lord/core';
import { createProvider, type LLMProvider, type StreamChunk } from '../providers/index.js';

export abstract class BaseAgent {
  abstract readonly type: AgentType;
  abstract readonly name: string;
  abstract readonly description: string;
  abstract readonly systemPrompt: string;
  abstract readonly color: string;
  abstract readonly icon: string;

  private provider: LLMProvider;
  protected session: AgentSession;

  constructor(providerConfig: ProviderConfig, workspaceRoot?: string) {
    this.provider = createProvider(providerConfig);
    const agentType = (this as { type?: AgentType }).type ?? 'custom';
    this.session = {
      id: generateId(),
      agentType,
      provider: providerConfig.provider,
      model: providerConfig.model,
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    if (workspaceRoot !== undefined) this.session.workspaceRoot = workspaceRoot;
  }

  getSession(): AgentSession {
    return { ...this.session };
  }

  getMessages(): AgentMessage[] {
    return [...this.session.messages];
  }

  clearHistory(): void {
    this.session.messages = [];
    this.session.updatedAt = Date.now();
  }

  /**
   * Send a user message and stream the response.
   * Returns the final complete response string.
   */
  async chat(
    userMessage: string,
    onChunk: (chunk: StreamChunk) => void,
    contextFiles?: string[],
  ): Promise<string> {
    const userMsg: AgentMessage = {
      id: generateId(),
      role: 'user',
      content: this.buildUserContent(userMessage, contextFiles),
      timestamp: Date.now(),
      agentType: this.type,
    };

    this.session.messages.push(userMsg);
    this.session.updatedAt = Date.now();

    let fullResponse = '';

    await this.provider.streamChat(
      this.session.messages,
      this.systemPrompt,
      (chunk) => {
        fullResponse += chunk.delta;
        onChunk(chunk);
      },
    );

    const assistantMsg: AgentMessage = {
      id: generateId(),
      role: 'assistant',
      content: fullResponse,
      timestamp: Date.now(),
      agentType: this.type,
    };

    this.session.messages.push(assistantMsg);
    this.session.updatedAt = Date.now();

    return fullResponse;
  }

  /** Inject file context into the user's message */
  private buildUserContent(message: string, contextFiles?: string[]): string {
    if (!contextFiles?.length) return message;

    const fileContext = contextFiles
      .map((file) => `<file path="${file}">\n[file content]\n</file>`)
      .join('\n');

    return `${fileContext}\n\n${message}`;
  }
}
