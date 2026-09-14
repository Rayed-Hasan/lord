// LORD IDE Web — MCP Hub API
// GET /api/mcp — status of all catalog servers

import { AgentRuntime } from '@lord/agent-runtime';

const runtime = new AgentRuntime();

export async function GET() {
  const status = runtime.mcpHub.getStatus();
  return Response.json({
    servers: status,
    total: status.length,
    zeroConfig: status.filter((s) => s.zeroConfig).length,
    categories: Array.from(new Set(status.map((s) => s.category))),
  });
}
