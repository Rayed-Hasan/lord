import { describe, expect, it, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { AgentRuntime, WorkspaceTools } from '../src/index.js';

type LifecycleInvoker = {
  executeLifecycleTool: (
    args: Record<string, unknown>,
    wsTools: WorkspaceTools | null,
  ) => Promise<string>;
};

describe('lifecycle_tool agent surface', () => {
  let dir: string;
  const runtimes: AgentRuntime[] = [];

  afterEach(async () => {
    for (const rt of runtimes.splice(0)) await rt.dispose();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function setup() {
    dir = mkdtempSync(join(tmpdir(), 'lord-agent-lc-'));
    writeFileSync(join(dir, 'app.txt'), 'hello\n', 'utf8');
    const rt = new AgentRuntime();
    runtimes.push(rt);
    const invoker = rt as unknown as LifecycleInvoker;
    const tools = new WorkspaceTools(dir);
    return { rt, invoker, tools };
  }

  it('creates a run, captures change, and runs a check', async () => {
    const { invoker, tools } = setup();
    const created = JSON.parse(
      await invoker.executeLifecycleTool({ op: 'create_run', goal: 'agent smoke' }, tools),
    ) as { id: string };
    expect(created.id).toMatch(/^run-/);

    await invoker.executeLifecycleTool({ op: 'capture_change', runId: created.id }, tools);

    const checkRaw = await invoker.executeLifecycleTool(
      {
        op: 'run_check',
        runId: created.id,
        name: 'read app',
        toolId: 'workspace.read_file',
        input: { path: 'app.txt' },
      },
      tools,
    );
    const check = JSON.parse(checkRaw) as { resultStatus: string };
    expect(check.resultStatus).toBe('passed');
  });

  it('executes read tools directly but refuses remote-mutate', async () => {
    const { invoker, tools } = setup();
    const out = await invoker.executeLifecycleTool(
      { op: 'call', toolId: 'workspace.read_file', input: { path: 'app.txt' } },
      tools,
    );
    expect(out).toContain('hello');

    const blocked = await invoker.executeLifecycleTool(
      { op: 'call', toolId: 'terraform.apply', input: { cwd: '.' } },
      tools,
    );
    expect(blocked).toMatch(/remote-mutate/i);
    expect(blocked).toMatch(/approval/i);

    const checkBlocked = await invoker.executeLifecycleTool(
      { op: 'run_check', runId: 'run-x', toolId: 'terraform.apply', input: { cwd: '.' } },
      tools,
    );
    expect(checkBlocked).toMatch(/failed/i);
  });

  it('enforces approval before executing remote mutations', async () => {
    const { invoker, tools } = setup();
    const created = JSON.parse(
      await invoker.executeLifecycleTool({ op: 'create_run', goal: 'deploy' }, tools),
    ) as { id: string };

    const apprRaw = await invoker.executeLifecycleTool(
      {
        op: 'request_approval',
        runId: created.id,
        environment: 'staging',
        summary: 'apply staging',
        toolId: 'terraform.apply',
        input: { cwd: '.' },
      },
      tools,
    );
    const approval = JSON.parse(apprRaw) as { id: string; decision: string };
    expect(approval.decision).toBe('pending');

    // Agent cannot self-approve: execute_approved must fail while pending.
    const execRaw = await invoker.executeLifecycleTool(
      { op: 'execute_approved', runId: created.id, approvalId: approval.id },
      tools,
    );
    expect(execRaw).toContain('failed');
    expect(execRaw).toMatch(/pending|approved/i);
  });

  it('requires workspaceRoot for lifecycle tools', async () => {
    const rt = new AgentRuntime();
    runtimes.push(rt);
    const invoker = rt as unknown as LifecycleInvoker;
    const out = await invoker.executeLifecycleTool({ op: 'list_tools' }, null);
    expect(out).toContain('workspaceRoot');
  });
});
