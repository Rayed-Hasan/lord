import { describe, it, expect } from 'vitest';
import {
  McpServerMode,
  createLordTools,
  MCP_PROTOCOL_VERSION,
  type McpToolDefinition,
} from '../src/server/index.js';

function makeServer(tools?: McpToolDefinition[]): McpServerMode {
  return new McpServerMode(
    tools ?? [
      {
        name: 'echo',
        description: 'Echo the input back',
        inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
        handler: (args) => String(args['text'] ?? ''),
      },
      {
        name: 'always-fails',
        inputSchema: { type: 'object' },
        handler: () => {
          throw new Error('boom');
        },
      },
    ],
    { instructions: 'LORD IDE MCP server' },
  );
}

async function request(server: McpServerMode, method: string, params?: unknown, id: number | string = 1): Promise<unknown> {
  const frame = await server.handleMessage(JSON.stringify({ jsonrpc: '2.0', id, method, ...(params !== undefined ? { params } : {}) }));
  expect(frame).not.toBeNull();
  return JSON.parse(frame!);
}

describe('MCP server mode (Phase 7.7)', () => {
  it('completes the MCP handshake', async () => {
    const server = makeServer();
    const init = (await request(server, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'claude-desktop', version: '1.0' },
    })) as { result: Record<string, unknown> };

    expect(init.result['protocolVersion']).toBe('2024-11-05'); // echoes the client
    expect(init.result['serverInfo']).toEqual({ name: 'lord-ide', version: '0.1.0' });
    expect((init.result['capabilities'] as { tools: unknown }).tools).toBeDefined();
    expect(init.result['instructions']).toBe('LORD IDE MCP server');
    expect(server.isInitialized).toBe(true);
    expect(MCP_PROTOCOL_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // notifications produce no response
    expect(await server.handleMessage(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }))).toBeNull();
  });

  it('lists tools without leaking handlers', async () => {
    const server = makeServer();
    const response = (await request(server, 'tools/list')) as { result: { tools: Array<Record<string, unknown>> } };
    expect(response.result.tools.map((t) => t['name'])).toEqual(['echo', 'always-fails']);
    expect(response.result.tools[0]!['inputSchema']).toBeDefined();
    expect(response.result.tools[0]!['handler']).toBeUndefined();
  });

  it('calls tools and wraps results in content blocks', async () => {
    const server = makeServer();
    const response = (await request(server, 'tools/call', {
      name: 'echo',
      arguments: { text: 'hello MCP' },
    })) as { result: { content: Array<{ type: string; text: string }>; isError: boolean } };

    expect(response.result.isError).toBe(false);
    expect(response.result.content[0]).toEqual({ type: 'text', text: 'hello MCP' });
  });

  it('returns tool failures as isError results, not protocol errors', async () => {
    const server = makeServer();
    const response = (await request(server, 'tools/call', { name: 'always-fails' })) as {
      result: { content: Array<{ text: string }>; isError: boolean };
    };
    expect(response.result.isError).toBe(true);
    expect(response.result.content[0]!.text).toBe('boom');
  });

  it('reports unknown tools and methods with proper JSON-RPC errors', async () => {
    const server = makeServer();
    const unknownTool = (await request(server, 'tools/call', { name: 'nope' }, 7)) as {
      id: number;
      error: { code: number };
    };
    expect(unknownTool.id).toBe(7);
    expect(unknownTool.error.code).toBe(-32602);

    const unknownMethod = (await request(server, 'resources/list', undefined, 8)) as { error: { code: number } };
    expect(unknownMethod.error.code).toBe(-32601);
  });

  it('handles parse errors, invalid requests, and notifications', async () => {
    const server = makeServer();
    const parseError = JSON.parse((await server.handleMessage('{oops'))!);
    expect(parseError.error.code).toBe(-32700);
    expect(parseError.id).toBeNull();

    const invalid = JSON.parse((await server.handleMessage(JSON.stringify({ id: 1, method: 'x' })))!);
    expect(invalid.error.code).toBe(-32600);

    // unknown notification → no response at all
    expect(await server.handleMessage(JSON.stringify({ jsonrpc: '2.0', method: 'nope/unknown' }))).toBeNull();
  });

  it('frames and parses stdio streams', () => {
    const framed = McpServerMode.frame({ jsonrpc: '2.0', id: 1, result: {} });
    expect(framed.endsWith('\n')).toBe(true);
    const frames = McpServerMode.parseFrames(`{"a":1}\n\n  {"b":2}  \n`);
    expect(frames).toEqual(['{"a":1}', '{"b":2}']);
  });

  it('exposes LORD tools through the default host adapter', async () => {
    const server = new McpServerMode(
      createLordTools({
        listSkills: () => [{ id: 'build', description: 'Build the project' }],
        runAgent: async (prompt, agent) => `${agent ?? 'code'}: ${prompt}`,
      }),
    );

    const list = (await request(server, 'tools/list')) as { result: { tools: Array<{ name: string }> } };
    expect(list.result.tools.map((t) => t.name)).toEqual(['lord_list_skills', 'lord_run_agent']);

    const skills = (await request(server, 'tools/call', { name: 'lord_list_skills' })) as {
      result: { content: Array<{ text: string }> };
    };
    expect(JSON.parse(skills.result.content[0]!.text)).toEqual([{ id: 'build', description: 'Build the project' }]);

    const run = (await request(server, 'tools/call', {
      name: 'lord_run_agent',
      arguments: { prompt: 'ship it', agent: 'devops' },
    })) as { result: { content: Array<{ text: string }>; isError: boolean } };
    expect(run.result.isError).toBe(false);
    expect(run.result.content[0]!.text).toBe('devops: ship it');

    const missing = (await request(server, 'tools/call', { name: 'lord_run_agent', arguments: {} })) as {
      result: { isError: boolean; content: Array<{ text: string }> };
    };
    expect(missing.result.isError).toBe(true);
    expect(missing.result.content[0]!.text).toContain('prompt is required');
  });
});
