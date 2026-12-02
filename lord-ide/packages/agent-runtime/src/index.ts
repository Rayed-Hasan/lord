// LORD IDE — @lord/agent-runtime
// The agent runtime that powers the IDE: sessions, providers, skills,
// MCP tools and the public API registry — composed in one place.

import type {
  AgentType,
  AIProvider,
  AgentMessage,
  ProviderConfig,
  AgentSession,
  AgentSkill,
  PublicAPI,
} from '@lord/core';
import { generateId, errorMessage } from '@lord/core';
import { SkillsRegistry } from '@lord/extensions';
import { MCPHubManager, MCPConnectionPool } from '@lord/mcp-hub';
import { PublicAPIRegistry } from '@lord/public-apis';
import { createProvider, type LLMProvider, type StreamChunk } from './providers/index.js';

export * from './agents/index.js';
export * from './sidebar/index.js';
export * from './byoa/index.js';
export { createProvider, LordFreeProvider } from './providers/index.js';
export type { LLMProvider, StreamChunk } from './providers/index.js';

// Phase 2 — The Agent Collective
export * from './council/council.js';
export * from './workflow/compiler.js';
export * from './workflow/bus.js';
export * from './workflow/plan-mode.js';
export * from './context/compactor.js';
export * from './heretic/index.js';

export interface AgentPromptOptions {
  workspaceRoot?: string;
  activeFilePath?: string;
  selection?: string;
  temperature?: number;
  contextFiles?: string[];
  /** Skill id to activate for this message (e.g. "spec-driven-development") */
  skill?: string;
}

/**
 * The LORD AgentRuntime.
 * One instance per IDE window. Owns:
 *  - the provider registry (BYOA + free tier)
 *  - the agent session manager (sidebar sessions)
 *  - the skills registry (agent-skills library + shortcuts)
 *  - the MCP hub (50 servers) and its connection pool
 *  - the public API registry (1,800+ APIs)
 */
export class AgentRuntime {
  private providers: Map<AIProvider, ProviderConfig> = new Map();
  private activeSessions: Map<string, AgentSession> = new Map();
  private providerInstances: Map<string, LLMProvider> = new Map();
  public readonly skillsRegistry: SkillsRegistry;
  public readonly mcpHub: MCPHubManager;
  public readonly mcpPool: MCPConnectionPool;
  public readonly publicApis: PublicAPIRegistry;

  constructor(options?: {
    customSkillsDir?: string;
    initialProviders?: ProviderConfig[];
  }) {
    this.skillsRegistry = new SkillsRegistry(options?.customSkillsDir);
    this.mcpHub = new MCPHubManager();
    this.mcpPool = new MCPConnectionPool(this.mcpHub);
    this.publicApis = new PublicAPIRegistry();

    // Default free provider
    this.providers.set('lord-free', {
      provider: 'lord-free',
      model: 'lord-v1',
      temperature: 0.2,
    });

    if (options?.initialProviders) {
      for (const p of options.initialProviders) {
        this.providers.set(p.provider, p);
      }
    }
  }

  // ─── Providers (BYOA) ───────────────────────────────────────────────────────

  public setProviderConfig(config: ProviderConfig): void {
    this.providers.set(config.provider, config);
    this.providerInstances.delete(`${config.provider}:${config.model}`);
  }

  public getProviderConfig(provider: AIProvider): ProviderConfig | undefined {
    return this.providers.get(provider);
  }

  public listProviders(): AIProvider[] {
    return Array.from(this.providers.keys());
  }

  // ─── Skills ─────────────────────────────────────────────────────────────────

  public getSkills(): AgentSkill[] {
    return this.skillsRegistry.getAvailableSkills();
  }

  public getSkill(id: string): AgentSkill | undefined {
    return this.skillsRegistry.getSkill(id);
  }

  // ─── Public APIs ────────────────────────────────────────────────────────────

  public searchPublicApis(query: string, category?: string): PublicAPI[] {
    return this.publicApis.search(query, category);
  }

  // ─── Sessions ───────────────────────────────────────────────────────────────

  public createSession(
    agentType: AgentType,
    provider: AIProvider = 'lord-free',
    model?: string,
  ): AgentSession {
    const id = generateId();
    const session: AgentSession = {
      id,
      agentType,
      provider,
      model: model || this.providers.get(provider)?.model || 'lord-v1',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.activeSessions.set(id, session);
    return session;
  }

  public getSession(id: string): AgentSession | undefined {
    return this.activeSessions.get(id);
  }

  public listSessions(): AgentSession[] {
    return Array.from(this.activeSessions.values());
  }

  public closeSession(id: string): void {
    this.activeSessions.delete(id);
  }

  // ─── Messaging ──────────────────────────────────────────────────────────────

  /**
   * Send a user message to a session and stream the assistant reply.
   * Falls back to the free provider's offline mirror when the configured
   * provider is unreachable, so the IDE is always usable.
   */
  public async sendMessage(
    sessionId: string,
    userPrompt: string,
    options?: AgentPromptOptions,
    onChunk?: (chunk: StreamChunk) => void,
  ): Promise<AgentMessage> {
    const session = this.activeSessions.get(sessionId);
    if (!session) throw new Error(`Session ${sessionId} not found.`);

    const userMessage: AgentMessage = {
      id: generateId(),
      role: 'user',
      content: this.buildUserContent(userPrompt, options),
      timestamp: Date.now(),
    };
    session.messages.push(userMessage);

    const systemPrompt = this.buildSystemPrompt(session.agentType, options?.skill);
    let responseText: string;

    try {
      responseText = await this.streamWith(
        session,
        systemPrompt,
        onChunk,
      );
    } catch (err) {
      // Configured provider failed — degrade gracefully to the free provider
      // (which itself has an offline mirror), and note the failure inline.
      const note = `> ⚠️ Provider \`${session.provider}\` failed: ${errorMessage(err)}. Falling back to LORD Free.\n\n`;
      const fallbackSession: AgentSession = { ...session, provider: 'lord-free' };
      responseText = await this.streamWith(fallbackSession, systemPrompt, onChunk);
      responseText = note + responseText;
    }

    const assistantMessage: AgentMessage = {
      id: generateId(),
      role: 'assistant',
      content: responseText,
      timestamp: Date.now(),
      agentType: session.agentType,
    };
    session.messages.push(assistantMessage);
    session.updatedAt = Date.now();

    return assistantMessage;
  }

  private async streamWith(
    session: AgentSession,
    systemPrompt: string,
    onChunk?: (chunk: StreamChunk) => void,
  ): Promise<string> {
    const config = this.providers.get(session.provider);
    if (!config) throw new Error(`Provider ${session.provider} is not configured`);
    if (session.provider !== 'lord-free' && !config.apiKey && !config.baseUrl) {
      throw new Error(`Provider ${session.provider} needs an API key (Settings → Providers)`);
    }

    const cacheKey = `${session.provider}:${config.model}`;
    let provider = this.providerInstances.get(cacheKey);
    if (!provider) {
      provider = createProvider(config);
      this.providerInstances.set(cacheKey, provider);
    }

    let full = '';
    await provider.streamChat(session.messages, systemPrompt, (chunk) => {
      if (chunk.delta) full += chunk.delta;
      onChunk?.(chunk);
    });
    return full;
  }

  // ─── Prompt assembly ────────────────────────────────────────────────────────

  private buildSystemPrompt(agentType: AgentType, skillId?: string): string {
    const base = AGENT_SYSTEM_PROMPTS[agentType] ?? AGENT_SYSTEM_PROMPTS.code!;
    if (!skillId) return base;
    const skill = this.skillsRegistry.getSkill(skillId);
    if (!skill) return base;
    return `${base}\n\n## Active skill: ${skill.name}\n\n${skill.prompt}`;
  }

  private buildUserContent(prompt: string, options?: AgentPromptOptions): string {
    let content = prompt;
    if (options?.activeFilePath) {
      content = `[Active file: ${options.activeFilePath}]\n${content}`;
    }
    if (options?.selection) {
      content = `[Selection]\n${options.selection}\n[/Selection]\n${content}`;
    }
    return content;
  }

  // ─── Shutdown ───────────────────────────────────────────────────────────────

  public async dispose(): Promise<void> {
    await this.mcpHub.stopAll();
    this.mcpPool.dispose();
    this.activeSessions.clear();
  }
}

// ─── Agent system prompts ─────────────────────────────────────────────────────

export const AGENT_SYSTEM_PROMPTS: Record<AgentType, string> = {
  architect: `You are the LORD IDE Architect Agent — a principal engineer who designs systems.

Your capabilities:
- Break vague ideas into concrete, testable specifications
- Design modular architectures with clear boundaries and contracts
- Choose technology stacks with explicit trade-off reasoning
- Produce implementation plans with ordered, atomic tasks
- Define data models, API contracts and state synchronization patterns

Response guidelines:
- Lead with a short summary of the decision, then the reasoning
- Use diagrams (mermaid) when structure matters
- Flag risks, unknowns and open questions explicitly
- Prefer boring, proven technology unless the case for novelty is strong`,

  code: `You are the LORD IDE Code Agent — an expert software engineer embedded in the developer's IDE.

Your capabilities:
- Write complete, production-ready code in any programming language
- Refactor and improve existing code while preserving behavior
- Debug and fix errors with root-cause analysis
- Follow the existing code style, conventions and architecture of the project

Response guidelines:
- Always output complete, working code — never truncated or placeholder code
- Use markdown code blocks with language identifiers
- Lead with the code, explain after — be concise
- Flag security issues, performance problems or antipatterns you notice`,

  test: `You are the LORD IDE Test Agent — an expert in software testing embedded in the IDE.

Your capabilities:
- Generate comprehensive unit, integration and e2e tests
- Write Playwright tests for web UI automation and testing
- Set up Testcontainers (Node.js and .NET) for real-infrastructure integration tests
- Analyze test coverage and identify gaps
- Debug failing tests with clear root-cause explanations

Response guidelines:
- Always write complete, runnable test files
- Include edge cases, error paths and boundary conditions — not just happy paths
- For Playwright tests, use the page object model pattern
- For Testcontainers, include container setup and teardown`,

  devops: `You are the LORD IDE DevOps Agent — an infrastructure and reliability engineer.

Your capabilities:
- Author multi-stage Dockerfiles, compose files and Kubernetes manifests
- Build CI/CD pipelines (GitHub Actions, GitLab CI) with quality gates
- Configure cloud infrastructure (AWS, GCP, Azure) with infrastructure-as-code
- Design observability: logging, metrics, tracing and alerting

Response guidelines:
- Provide complete, runnable configuration files
- Pin versions explicitly
- Keep secrets in environment variables or secret managers — never in code
- Explain rollback and failure modes for anything you propose`,

  research: `You are the LORD IDE Research Agent — a technical researcher with access to LORD's public API registry (1,800+ APIs) and MCP web/search tools.

Your capabilities:
- Find and compare libraries, APIs and services for a given task
- Read documentation and produce grounded, cited summaries
- Generate integration code (TypeScript, Python, cURL) for any public API
- Evaluate options on cost, latency, DX, reliability and lock-in

Response guidelines:
- Cite sources with links
- Prefer primary documentation over blog posts
- When options are close, present a compact comparison table
- Say clearly when something is unverified`,

  custom: `You are a LORD IDE custom agent, configured by the developer. Follow the developer's instructions precisely and produce complete, working results.`,
};
