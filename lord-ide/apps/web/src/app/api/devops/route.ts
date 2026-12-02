// LORD IDE Web — DevOps Command Center API
// POST /api/devops — execute native Terraform, Ansible, ArgoCD, Jenkins, CircleCI, Prometheus, Docker, or Pipeline actions

import { executeDevOpsAction, type DevOpsActionRequest } from '@lord/devops';
import { runCommand } from '@lord/testing';

const webExecutor = {
  exec: (command: string, args: string[], options?: { cwd?: string }) =>
    runCommand(command, args, { ...(options?.cwd ? { cwd: options.cwd } : {}), timeoutMs: 300_000 }),
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as DevOpsActionRequest;
    if (!body?.tool || !body?.action) {
      return Response.json({ error: 'Missing required fields: tool, action' }, { status: 400 });
    }
    const result = await executeDevOpsAction(webExecutor, body);
    return Response.json({ ok: true, result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
