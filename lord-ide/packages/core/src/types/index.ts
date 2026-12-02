// LORD IDE — Core Types

/** Supported AI providers */
export type AIProvider =
  | 'anthropic'
  | 'openai'
  | 'google'
  | 'groq'
  | 'mistral'
  | 'cohere'
  | 'ollama'
  | 'openai-compatible'
  | 'lord-free';

/** Agent types built into LORD */
export type AgentType =
  | 'architect'
  | 'code'
  | 'test'
  | 'devops'
  | 'research'
  | 'custom';

/** A single agent message in a conversation */
export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp: number;
  agentType?: AgentType;
  toolCalls?: ToolCall[];
  toolResults?: ToolResult[];
}

/** Represents a call to an MCP tool */
export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

/** Result from an MCP tool */
export interface ToolResult {
  toolCallId: string;
  content: string | Record<string, unknown>;
  isError?: boolean;
}

/** Agent conversation session */
export interface AgentSession {
  id: string;
  agentType: AgentType;
  provider: AIProvider;
  model: string;
  messages: AgentMessage[];
  createdAt: number;
  updatedAt: number;
  workspaceRoot?: string;
}

/** User's AI provider configuration */
export interface ProviderConfig {
  provider: AIProvider;
  apiKey?: string;
  baseUrl?: string;
  model: string;
  maxTokens?: number;
  temperature?: number;
}

/** LORD IDE global configuration */
export interface LordConfig {
  defaultProvider: AIProvider;
  providers: ProviderConfig[];
  mcpServers: MCPServerConfig[];
  agentSkillsPath?: string;
  telemetryEnabled: boolean;
  autoUpdateEnabled: boolean;
  theme: 'dark' | 'light' | 'system';
}

/** MCP server configuration */
export interface MCPServerConfig {
  id: string;
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  enabled: boolean;
  category: MCPCategory;
}

export type MCPCategory =
  | 'filesystem'
  | 'git'
  | 'database'
  | 'cloud'
  | 'communication'
  | 'browser'
  | 'search'
  | 'devtools'
  | 'custom';

/** Public API registry entry (schema mirrors public-apis README tables) */
export interface PublicAPI {
  name: string;
  description: string;
  auth: 'apiKey' | 'oauth' | 'none' | string;
  https: boolean;
  cors: 'yes' | 'no' | 'unknown' | string;
  link: string;
  category: string;
}

/** Agent skill definition (compatible with SKILL.md frontmatter) */
export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  prompt: string;
  tags: string[];
  author?: string;
  version: string;
}

/** File edit operation */
export interface FileEdit {
  path: string;
  originalContent: string;
  newContent: string;
  diff?: string;
}

/** Test run result */
export interface TestRunResult {
  framework: 'playwright' | 'selenium' | 'testcontainers' | 'vitest' | 'jest' | 'mocha';
  passed: number;
  failed: number;
  skipped: number;
  duration: number;
  failures: TestFailure[];
}

export interface TestFailure {
  testName: string;
  message: string;
  stack?: string;
  screenshot?: string;
}

/** The result of a command executed by the LORD shell */
export interface ShellCommandResult {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}
