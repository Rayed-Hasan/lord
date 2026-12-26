// LORD IDE Web — Agent API (SSE streaming)
// POST /api/agent { sessionId?, agentType, message, skill?, provider? }

import { NextRequest } from 'next/server';
import { AgentRuntime } from '@lord/agent-runtime';
import type { AgentType, AIProvider, ProviderConfig } from '@lord/core';

// One runtime per server process
const runtime = new AgentRuntime();

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

interface AgentRequestBody {
  sessionId?: string;
  agentType?: AgentType;
  message: string;
  skill?: string;
  provider?: AIProvider;
  providerConfig?: ProviderConfig;
  workspaceRoot?: string;
  activeFilePath?: string;
  contextFiles?: string[];
}

export async function POST(req: NextRequest) {
  let body: AgentRequestBody;
  try {
    body = (await req.json()) as AgentRequestBody;
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body.message?.trim()) {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }

  if (body.providerConfig?.provider) {
    runtime.setProviderConfig(body.providerConfig);
  }

  const chosenProvider = body.providerConfig?.provider ?? body.provider ?? 'lord-free';
  const session =
    (body.sessionId ? runtime.getSession(body.sessionId) : undefined) ??
    runtime.createSession(body.agentType ?? 'code', chosenProvider, body.providerConfig?.model);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      send('session', { sessionId: session.id, agentType: session.agentType });

      try {
        const reply = await runtime.sendMessage(
          session.id,
          body.message,
          {
            ...(body.skill ? { skill: body.skill } : {}),
            ...(body.workspaceRoot ? { workspaceRoot: body.workspaceRoot } : {}),
            ...(body.activeFilePath ? { activeFilePath: body.activeFilePath } : {}),
            ...(body.contextFiles?.length ? { contextFiles: body.contextFiles } : {}),
          },
          (chunk) => {
            if (chunk.delta) send('delta', { delta: chunk.delta });
          },
        );
        send('done', { sessionId: session.id, messageId: reply.id });
      } catch (err) {
        send('error', { message: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
