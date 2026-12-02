// LORD IDE Web — Heretic LLM Steering API
// POST /api/heretic — check Heretic status, generate configs, run ablation/evaluation, or build Ollama BYOA targets

import { executeHereticAction, type HereticActionRequest } from '@lord/agent-runtime';
import { runCommand } from '@lord/testing';

const hereticExecutor = {
  exec: (command: string, args: string[], options?: { cwd?: string; env?: Record<string, string> }) =>
    runCommand(command, args, {
      ...(options?.cwd ? { cwd: options.cwd } : {}),
      ...(options?.env ? { env: options.env } : {}),
      timeoutMs: 600_000,
    }),
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as HereticActionRequest;
    if (!body?.action) {
      return Response.json({ ok: false, error: 'Missing required field: action' }, { status: 400 });
    }
    const result = await executeHereticAction(hereticExecutor, body);
    return Response.json({ ok: true, result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
