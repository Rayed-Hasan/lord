// LORD IDE — Core Constants

export const LORD_VERSION = '0.1.0';
export const LORD_IDE_NAME = 'LORD IDE';
export const LORD_WEBSITE = 'https://lordide.dev';
export const LORD_GITHUB = 'https://github.com/lordide/lord-ide';
export const LORD_DOCS = 'https://docs.lordide.dev';
export const LORD_DISCORD = 'https://discord.gg/lordide';

/** Default AI model per provider */
export const DEFAULT_MODELS: Record<string, string> = {
  anthropic: 'claude-3-5-sonnet-20241022',
  openai: 'gpt-4o',
  google: 'gemini-2.0-flash-exp',
  groq: 'llama-3.3-70b-versatile',
  mistral: 'mistral-large-latest',
  ollama: 'llama3.2',
  'lord-free': 'lord-v1',
};

/** MCP server IDs for built-in LORD servers */
export const BUILTIN_MCP_SERVERS = [
  'lord-filesystem',
  'lord-git',
  'lord-github',
  'lord-gitlab',
  'lord-postgres',
  'lord-mysql',
  'lord-mongodb',
  'lord-redis',
  'lord-sqlite',
  'lord-aws',
  'lord-gcp',
  'lord-azure',
  'lord-slack',
  'lord-playwright',
  'lord-search',
  'lord-memory',
] as const;

export type BuiltinMCPServer = (typeof BUILTIN_MCP_SERVERS)[number];

/** Agent sidebar panel IDs */
export const AGENT_PANEL_ID = 'lord.agentSidebar';
export const MCP_PANEL_ID = 'lord.mcpHub';
export const TEST_PANEL_ID = 'lord.testRunner';
export const API_PANEL_ID = 'lord.publicApis';

/** Terminal agent command prefix */
export const CLAW_CMD = 'claw';

/** Event names used across the IDE */
export const EVENTS = {
  AGENT_MESSAGE: 'lord:agent:message',
  AGENT_SESSION_START: 'lord:agent:session:start',
  AGENT_SESSION_END: 'lord:agent:session:end',
  MCP_TOOL_CALL: 'lord:mcp:tool:call',
  MCP_TOOL_RESULT: 'lord:mcp:tool:result',
  MCP_SERVER_CONNECT: 'lord:mcp:server:connect',
  MCP_SERVER_DISCONNECT: 'lord:mcp:server:disconnect',
  TEST_RUN_START: 'lord:test:run:start',
  TEST_RUN_END: 'lord:test:run:end',
  FILE_EDIT: 'lord:file:edit',
  CONFIG_CHANGE: 'lord:config:change',
} as const;
