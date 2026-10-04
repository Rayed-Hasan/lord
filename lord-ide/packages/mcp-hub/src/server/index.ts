// LORD IDE — MCP Server Mode (Phase 7.7)
// LORD IDE itself acts as a Model Context Protocol server so Claude Desktop,
// Cursor, and other external tools can call LORD's tools over stdio.
// Implements the MCP handshake (initialize → initialized), tools/list, and
// tools/call as a pure message handler; the host owns the transport.
// IntelliJ MCP server mode inspired.

export const MCP_PROTOCOL_VERSION = '2025-06-18';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpToolDefinition {
  name: string;
  description?: string;
  /** JSON Schema for the tool's `arguments`. */
  inputSchema: Record<string, unknown>;
  handler: (args: Record<string, unknown>) => Promise<string> | string;
}

export interface McpServerOptions {
  name?: string;
  version?: string;
  instructions?: string;
  protocolVersion?: string;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number | string | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;

/**
 * MCP server mode. Feed raw JSON-RPC messages in; get response frames out
 * (notifications and valid one-way requests return `null` — send nothing).
 */
export class McpServerMode {
  private initialized = false;

  constructor(
    private readonly tools: McpToolDefinition[],
    private readonly options: McpServerOptions = {},
  ) {}

  public get isInitialized(): boolean {
    return this.initialized;
  }

  public get toolNames(): string[] {
    return this.tools.map((t) => t.name);
  }

  /** Serialize a response as a newline-delimited JSON stdio frame. */
  public static frame(response: unknown): string {
    return JSON.stringify(response) + '\n';
  }

  /** Split a newline-delimited JSON stdio stream into message strings. */
  public static parseFrames(stream: string): string[] {
    return stream
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  /** Handle one raw JSON-RPC message. Returns the response frame or null. */
  public async handleMessage(raw: string): Promise<string | null> {
    let request: JsonRpcRequest;
    try {
      request = JSON.parse(raw) as JsonRpcRequest;
    } catch {
      return McpServerMode.frame({ jsonrpc: '2.0', id: null, error: { code: PARSE_ERROR, message: 'Parse error' } });
    }

    if (typeof request?.method !== 'string' || request.jsonrpc !== '2.0') {
      const id = typeof request?.id === 'number' || typeof request?.id === 'string' ? request.id : null;
      return McpServerMode.frame({ jsonrpc: '2.0', id, error: { code: INVALID_REQUEST, message: 'Invalid Request' } });
    }

    const id = request.id;
    const isNotification = id === undefined;

    try {
      const result = await this.dispatch(request.method, request.params ?? {});
      if (isNotification) return null;
      const response: JsonRpcResponse = { jsonrpc: '2.0', id: id ?? null, result };
      return McpServerMode.frame(response);
    } catch (err) {
      // Notifications never receive error responses.
      if (isNotification) return null;
      const rpcError =
        err instanceof RpcError
          ? { code: err.code, message: err.message }
          : { code: INTERNAL_ERROR, message: err instanceof Error ? err.message : String(err) };
      return McpServerMode.frame({ jsonrpc: '2.0', id: id ?? null, error: rpcError });
    }
  }

  private async dispatch(method: string, params: Record<string, unknown>): Promise<unknown> {
    switch (method) {
      case 'initialize':
        this.initialized = true;
        return {
          protocolVersion: params['protocolVersion'] ?? this.options.protocolVersion ?? MCP_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: {
            name: this.options.name ?? 'lord-ide',
            version: this.options.version ?? '0.1.0',
          },
          ...(this.options.instructions !== undefined ? { instructions: this.options.instructions } : {}),
        };

      case 'notifications/initialized':
        return {};

      case 'ping':
        return {};

      case 'tools/list':
        return {
          tools: this.tools.map((tool) => ({
            name: tool.name,
            ...(tool.description !== undefined ? { description: tool.description } : {}),
            inputSchema: tool.inputSchema,
          })),
        };

      case 'tools/call': {
        const name = params['name'];
        if (typeof name !== 'string') {
          throw new RpcError(INVALID_PARAMS, 'tools/call requires a tool name');
        }
        const tool = this.tools.find((t) => t.name === name);
        if (!tool) {
          throw new RpcError(INVALID_PARAMS, `Unknown tool: ${name}`);
        }
        const args = (params['arguments'] as Record<string, unknown> | undefined) ?? {};
        try {
          const text = await tool.handler(args);
          return { content: [{ type: 'text', text }], isError: false };
        } catch (err) {
          // Tool failures are protocol-level results, not JSON-RPC errors.
          return {
            content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
            isError: true,
          };
        }
      }

      default:
        throw new RpcError(METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  }
}

class RpcError extends Error {
  constructor(
    public readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'RpcError';
  }
}

/** Capabilities the host provides when exposing LORD tools to other MCP clients. */
export interface LordToolHost {
  listSkills(): Array<{ id: string; description?: string }>;
  runAgent(prompt: string, agent?: string): Promise<string>;
}

/** The default LORD tool set exposed in server mode. */
export function createLordTools(host: LordToolHost): McpToolDefinition[] {
  return [
    {
      name: 'lord_list_skills',
      description: 'List the agent skills available in LORD IDE.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      handler: () => {
        const skills = host.listSkills();
        return JSON.stringify(skills, null, 2);
      },
    },
    {
      name: 'lord_run_agent',
      description: 'Send a prompt to a LORD IDE agent and return its response.',
      inputSchema: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'The task for the agent' },
          agent: { type: 'string', description: 'Agent type: architect, code, test, devops, research' },
        },
        required: ['prompt'],
        additionalProperties: false,
      },
      handler: async (args) => {
        const prompt = args['prompt'];
        if (typeof prompt !== 'string' || prompt.length === 0) {
          throw new Error('prompt is required');
        }
        const agent = typeof args['agent'] === 'string' ? args['agent'] : undefined;
        return host.runAgent(prompt, agent);
      },
    },
  ];
}
