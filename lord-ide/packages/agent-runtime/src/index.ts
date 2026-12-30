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
import { LifecycleService } from '@lord/lifecycle';
import { createProvider, type LLMProvider, type StreamChunk } from './providers/index.js';
import {
  WorkspaceTools,
  parseToolInvocations,
  type ProposedWorkspaceEdit,
} from './workspace-tools.js';

export * from './agents/index.js';
export * from './sidebar/index.js';
export * from './byoa/index.js';
export * from './workspace-tools.js';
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
  /** Callback fired when an agent proposes a file edit for user review/apply. */
  onProposedEdit?: (edit: ProposedWorkspaceEdit) => void;
  /** Max tool-call loop iterations per user turn (default 4). */
  maxToolIterations?: number;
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
  private readonly lifecycleServices = new Map<string, LifecycleService>();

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

    const wsTools = options?.workspaceRoot ? new WorkspaceTools(options.workspaceRoot) : null;
    const enrichedUserContent = await this.buildUserContent(userPrompt, options, wsTools);
    const userMessage: AgentMessage = {
      id: generateId(),
      role: 'user',
      content: enrichedUserContent,
      timestamp: Date.now(),
    };
    session.messages.push(userMessage);

    const mcpTools = await this.mcpPool.listAllTools().catch(() => ({}));
    const systemPrompt = this.buildSystemPrompt(session.agentType, options?.skill, {
      hasWorkspace: Boolean(wsTools),
      mcpTools,
    });

    const maxTurns = options?.maxToolIterations ?? 4;
    let finalResponse = '';

    for (let turn = 0; turn < maxTurns; turn++) {
      let responseText: string;
      try {
        responseText = await this.streamWith(session, systemPrompt, onChunk);
      } catch (err) {
        const note = `> ⚠️ Provider \`${session.provider}\` failed: ${errorMessage(err)}. Falling back to LORD Free.\n\n`;
        const fallbackSession: AgentSession = { ...session, provider: 'lord-free' };
        responseText = note + (await this.streamWith(fallbackSession, systemPrompt, onChunk));
      }

      const invocations = parseToolInvocations(responseText);
      if (invocations.length === 0) {
        finalResponse = responseText;
        break;
      }

      session.messages.push({
        id: generateId(),
        role: 'assistant',
        content: responseText,
        timestamp: Date.now(),
        agentType: session.agentType,
      });

      const toolOutputs: string[] = [];
      for (const call of invocations) {
        const out = await this.executeToolCall(call.name, call.args, wsTools, options);
        toolOutputs.push(`[Tool ${call.name} result]\n${out}`);
        onChunk?.({ delta: `\n\n> Executed \`${call.name}\`\n\n`, done: false });
      }

      session.messages.push({
        id: generateId(),
        role: 'user',
        content: `${toolOutputs.join('\n\n')}\n\nContinue and provide the final answer or next tool call.`,
        timestamp: Date.now(),
      });
      finalResponse = responseText;
    }

    const assistantMessage: AgentMessage = {
      id: generateId(),
      role: 'assistant',
      content: finalResponse,
      timestamp: Date.now(),
      agentType: session.agentType,
    };
    session.messages.push(assistantMessage);
    session.updatedAt = Date.now();

    return assistantMessage;
  }

  private async executeToolCall(
    name: string,
    args: Record<string, unknown>,
    wsTools: WorkspaceTools | null,
    options?: AgentPromptOptions,
  ): Promise<string> {
    try {
      if (name === 'read_file' && wsTools) {
        return await wsTools.readFile(String(args['path'] ?? ''));
      }
      if (name === 'list_dir' && wsTools) {
        const entries = await wsTools.listDir(String(args['path'] ?? '.'));
        return JSON.stringify(entries);
      }
      if (name === 'search_workspace' && wsTools) {
        const hits = await wsTools.searchWorkspace(String(args['query'] ?? ''), Number(args['limit'] ?? 30));
        return JSON.stringify(hits);
      }
      if (name === 'propose_edit' && wsTools) {
        const edit = await wsTools.proposeEdit(
          String(args['path'] ?? ''),
          String(args['patch'] ?? args['content'] ?? ''),
        );
        options?.onProposedEdit?.(edit);
        return JSON.stringify({ status: 'proposed_for_review', path: edit.path, engine: edit.engine });
      }
      if (name === 'mcp_call') {
        const serverId = String(args['serverId'] ?? '');
        const toolName = String(args['toolName'] ?? '');
        const toolArgs = (args['arguments'] as Record<string, unknown> | undefined) ?? {};
        const res = await this.mcpPool.callTool(serverId, toolName, toolArgs);
        return JSON.stringify(res);
      }
      if (name === 'lifecycle_tool') {
        return await this.executeLifecycleTool(args, wsTools);
      }
      return `Tool '${name}' is unavailable (missing workspaceRoot or unknown tool).`;
    } catch (err) {
      return `Tool '${name}' failed: ${errorMessage(err)}`;
    }
  }

  private lifecycleService(workspaceRoot: string): LifecycleService {
    let svc = this.lifecycleServices.get(workspaceRoot);
    if (!svc) {
      svc = new LifecycleService(workspaceRoot);
      this.lifecycleServices.set(workspaceRoot, svc);
    }
    return svc;
  }

  /**
   * Host-only approval proof factory. Electron invokes this only after its
   * native confirmation dialog returns an explicit approval decision.
   */
  public async createLifecycleApprovalProof(
    workspaceRoot: string,
    runId: string,
    approvalId: string,
    decision: 'approved' | 'denied',
    principal: string,
  ) {
    return this.lifecycleService(workspaceRoot).createApprovalProof(runId, approvalId, decision, principal);
  }

  /** Returns server-stored approval details for the native confirmation UI. */
  public async getLifecycleApprovalForConfirmation(workspaceRoot: string, runId: string, approvalId: string) {
    const run = await this.lifecycleService(workspaceRoot).getRun(runId);
    const approval = run.approvals.find((item) => item.id === approvalId);
    if (!approval) throw new Error(`Approval not found: ${approvalId}`);
    if (approval.decision !== 'pending') throw new Error(`Approval is already ${approval.decision}`);
    return approval;
  }

  /**
   * Structured lifecycle surface for agents. Read/local-write tools execute
   * directly; remote-mutate tools can only be requested as approvals — a human
   * must approve them before `execute_approved` will run anything.
   */
  private async executeLifecycleTool(
    args: Record<string, unknown>,
    wsTools: WorkspaceTools | null,
  ): Promise<string> {
    const root = wsTools?.root;
    if (!root) return 'lifecycle_tool requires a workspaceRoot.';
    const svc = this.lifecycleService(root);
    const op = String(args['op'] ?? 'call');
    const str = (key: string) => (args[key] !== undefined ? String(args[key]) : undefined);
    const rec = (key: string) => args[key] as Record<string, unknown> | undefined;

    try {
      switch (op) {
        case 'list_tools':
          return JSON.stringify(
            svc.listTools().map((t) => ({ id: t.id, risk: t.risk, title: t.title })),
          );
        case 'create_run': {
          const run = await svc.createRun({
            goal: String(args['goal'] ?? ''),
            title: str('title'),
            actor: 'agent',
            runType: args['runType'] as never,
          });
          return JSON.stringify({ id: run.id, status: run.status, runType: run.runType });
        }
        case 'capture_change': {
          const run = await svc.captureChange(String(args['runId'] ?? ''), {
            summary: str('summary'),
            notes: args['notes'] as string[] | undefined,
          });
          return JSON.stringify({ id: run.id, status: run.status });
        }
        case 'recommend': {
          const files = Array.isArray(args['files']) ? (args['files'] as string[]) : undefined;
          const analysis = await svc.recommendChecks(String(args['runId'] ?? ''), files);
          return JSON.stringify(analysis);
        }
        case 'run_check': {
          const check = await svc.runCheck(String(args['runId'] ?? ''), {
            name: str('name'),
            kind: args['kind'] as never,
            toolId: String(args['toolId'] ?? ''),
            input: rec('input'),
            actor: 'agent',
            unattended: true,
          });
          return JSON.stringify({ id: check.id, status: check.status, resultStatus: check.resultStatus });
        }
        case 'call': {
          const toolId = String(args['toolId'] ?? '');
          const result = await svc.executeToolDirect(toolId, rec('input') ?? {}, {
            actor: 'agent',
            unattended: true,
          });
          return JSON.stringify(result.output);
        }
        case 'request_approval': {
          const approval = await svc.requestApproval(String(args['runId'] ?? ''), {
            environment: String(args['environment'] ?? ''),
            summary: String(args['summary'] ?? ''),
            toolId: String(args['toolId'] ?? ''),
            input: rec('input'),
            blastRadius: str('blastRadius'),
            rollback: str('rollback'),
          });
          return JSON.stringify({ id: approval.id, decision: approval.decision, fingerprint: approval.fingerprint });
        }
        case 'execute_approved': {
          const action = await svc.executeApprovedAction(
            String(args['runId'] ?? ''),
            String(args['approvalId'] ?? ''),
            { actor: 'agent' },
          );
          return JSON.stringify({ id: action.id, status: action.status });
        }
        case 'add_proof': {
          const proof = await svc.addProof(String(args['runId'] ?? ''), {
            kind: (args['kind'] as never) ?? 'health',
            environment: String(args['environment'] ?? ''),
            toolId: String(args['toolId'] ?? ''),
            input: rec('input'),
            target: str('target'),
            summary: str('summary'),
          });
          return JSON.stringify({ id: proof.id, status: proof.status });
        }
        case 'complete': {
          const run = await svc.completeRun(String(args['runId'] ?? ''), str('summary'));
          return JSON.stringify({ id: run.id, status: run.status });
        }
        case 'get_run': {
          const run = await svc.getRun(String(args['runId'] ?? ''));
          return JSON.stringify({
            id: run.id,
            status: run.status,
            goal: run.goal,
            checks: run.checks.map((c) => ({ name: c.name, resultStatus: c.resultStatus })),
            approvals: run.approvals.map((a) => ({ id: a.id, decision: a.decision, environment: a.mutation.environment })),
            actions: run.actions.map((a) => ({ toolId: a.toolId, status: a.status })),
            proof: run.proof.map((p) => ({ kind: p.kind, status: p.status })),
          });
        }
        default:
          return `Unknown lifecycle op: ${op}`;
      }
    } catch (err) {
      return `lifecycle_tool failed: ${errorMessage(err)}`;
    }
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

  private buildSystemPrompt(
    agentType: AgentType,
    skillId?: string,
    context?: {
      hasWorkspace?: boolean;
      mcpTools?: Record<string, Array<{ name: string; description?: string }>>;
    },
  ): string {
    let prompt = AGENT_SYSTEM_PROMPTS[agentType] ?? AGENT_SYSTEM_PROMPTS.code!;
    if (skillId) {
      const skill = this.skillsRegistry.getSkill(skillId);
      if (skill) {
        prompt += `\n\n## Active skill: ${skill.name}\n\n${skill.prompt}`;
      }
    }

    if (context?.hasWorkspace) {
      prompt += `\n\n## Workspace Tools
You can inspect and propose edits to the developer's workspace using <lord_tool name="...">{"..."}</lord_tool> tags:
- <lord_tool name="read_file">{"path":"relative/path"}</lord_tool>
- <lord_tool name="list_dir">{"path":"."}</lord_tool>
- <lord_tool name="search_workspace">{"query":"symbolOrText","limit":20}</lord_tool>
- <lord_tool name="propose_edit">{"path":"relative/path","patch":"<<<<<<< ORIGINAL\\n...\\n=======\\n...\\n>>>>>>> UPDATED"}</lord_tool>
Edits proposed via \`propose_edit\` are shown to the user for review & apply.

You can also drive the persisted lifecycle run via <lord_tool name="lifecycle_tool">{"op":"...", ...}</lord_tool>:
- {"op":"create_run","goal":"..."} → {"id":"run-..."}
- {"op":"capture_change","runId":"..."} records goal, git state, and diffs
- {"op":"run_check","runId":"...","toolId":"workspace.read_file","input":{"path":"..."}} runs a typed check (read/local-write tools)
- {"op":"call","toolId":"git.status","input":{}} executes a read/local-write tool directly
- {"op":"request_approval","runId":"...","environment":"staging","summary":"...","toolId":"terraform.apply","input":{"cwd":"infra"}} asks a human to approve a remote mutation — you cannot approve it yourself
- {"op":"execute_approved","runId":"...","approvalId":"..."} runs the mutation only after human approval
- {"op":"add_proof","runId":"...","kind":"health","environment":"staging","toolId":"docker.health","input":{"container":"api"}}
- {"op":"complete","runId":"..."} finishes the run once evidence exists
- {"op":"get_run","runId":"..."} inspects recorded stages
Remote mutations (terraform.apply/destroy, kubernetes.apply_manifest, helm.upgrade/rollback) ALWAYS require op=request_approval first.`;
    }

    const mcpEntries = Object.entries(context?.mcpTools ?? {}).filter(([, tools]) => tools.length > 0);
    if (mcpEntries.length > 0) {
      const lines = mcpEntries.flatMap(([serverId, tools]) =>
        tools.map((t) => `- ${serverId}/${t.name}${t.description ? `: ${t.description}` : ''}`),
      );
      prompt += `\n\n## Connected MCP Tools
Call any connected MCP tool via:
<lord_tool name="mcp_call">{"serverId":"<server>","toolName":"<tool>","arguments":{}}</lord_tool>
Available tools:\n${lines.join('\n')}`;
    }

    return prompt;
  }

  private async buildUserContent(
    prompt: string,
    options?: AgentPromptOptions,
    wsTools?: WorkspaceTools | null,
  ): Promise<string> {
    const sections: string[] = [];

    const filesToRead = new Set<string>();
    if (options?.activeFilePath) filesToRead.add(options.activeFilePath);
    for (const cf of options?.contextFiles ?? []) {
      if (cf) filesToRead.add(cf);
    }

    if (wsTools && filesToRead.size > 0) {
      for (const filePath of filesToRead) {
        try {
          const text = await wsTools.readFile(filePath, 16_000);
          sections.push(`[File: ${filePath}]\n\`\`\`\n${text}\n\`\`\`\n[/File]`);
        } catch {
          sections.push(`[File: ${filePath}] (unreadable or outside workspace)`);
        }
      }
    } else if (options?.activeFilePath) {
      sections.push(`[Active file: ${options.activeFilePath}]`);
    }

    if (options?.selection) {
      sections.push(`[Selection]\n${options.selection}\n[/Selection]`);
    }

    sections.push(prompt);
    return sections.join('\n\n');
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
