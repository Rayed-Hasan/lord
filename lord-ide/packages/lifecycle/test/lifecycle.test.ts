import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { ShellCommandResult } from '@lord/core';
import {
  LifecycleService,
  LifecycleRunStore,
  TOOL_CATALOG,
  UniversalRunner,
  stableStringify,
  toolContract,
  validateToolInput,
  ToolInputValidationError,
} from '../src/index.js';

let root: string;
let service: LifecycleService;

const fakeExecutor = {
  exec: async (command: string, args: string[]): Promise<ShellCommandResult> => ({
    command: [command, ...args].join(' '),
    exitCode: 0,
    stdout: 'fake-devops-output',
    stderr: '',
    durationMs: 1,
  }),
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'lord-lifecycle-'));
  writeFileSync(join(root, 'hello.txt'), 'hello lifecycle\n');
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'src', 'app.ts'), 'export const x = 1;\n');
  service = new LifecycleService(root, {
    runner: new UniversalRunner({ defaultTimeoutMs: 10_000 }),
    executor: fakeExecutor,
  });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('tool catalog', () => {
  it('exposes typed tools across all three risk tiers', () => {
    const risks = new Set(TOOL_CATALOG.map((t) => t.risk));
    expect(risks).toEqual(new Set(['read', 'local-write', 'remote-mutate']));
    for (const tool of TOOL_CATALOG) {
      expect(tool.inputSchema).toBeDefined();
      expect(tool.timeoutMs).toBeGreaterThan(0);
    }
  });

  it('classifies terraform apply and kubernetes apply as remote-mutate', () => {
    expect(toolContract('terraform.apply')?.risk).toBe('remote-mutate');
    expect(toolContract('kubernetes.apply_manifest')?.risk).toBe('remote-mutate');
    expect(toolContract('helm.upgrade')?.risk).toBe('remote-mutate');
    expect(toolContract('terraform.plan')?.risk).toBe('read');
  });
});

describe('schema validation', () => {
  it('accepts valid input and rejects unknown keys', () => {
    const schema = toolContract('workspace.read_file')!.inputSchema;
    expect(validateToolInput(schema, { path: 'hello.txt' })).toEqual({ path: 'hello.txt' });
    expect(() => validateToolInput(schema, { path: 'x', bogus: 1 })).toThrow(ToolInputValidationError);
    expect(() => validateToolInput(schema, {})).toThrow(ToolInputValidationError);
  });

  it('validates string maps and enums', () => {
    const vars = validateToolInput(toolContract('terraform.plan')!.inputSchema, {
      cwd: 'infra',
      vars: { region: 'us-east-1' },
    });
    expect(vars['vars']).toEqual({ region: 'us-east-1' });
    expect(() =>
      validateToolInput(toolContract('security.syft_sbom')!.inputSchema, {
        target: 'dir:.',
        format: 'yaml',
      }),
    ).toThrow(ToolInputValidationError);
  });

  it('stableStringify is deterministic for fingerprints', () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: 3 } })).toBe(stableStringify({ a: { c: 3, d: 2 }, b: 1 }));
  });
});

describe('run persistence', () => {
  it('creates, loads, and lists runs under .lord/lifecycle', async () => {
    const run = await service.createRun({ goal: 'Ship the thing', actor: 'alice' });
    expect(run.status).toBe('draft');
    const loaded = await service.getRun(run.id);
    expect(loaded.goal).toBe('Ship the thing');
    expect(existsSync(join(root, '.lord', 'lifecycle', run.id, 'run.json'))).toBe(true);
    const list = await service.listRuns();
    expect(list.some((r) => r.id === run.id)).toBe(true);
  });
});

describe('checks and proof', () => {
  it('runs a read check and records passed evidence', async () => {
    const run = await service.createRun({ goal: 'verify file read' });
    await service.captureChange(run.id);
    const check = await service.runCheck(run.id, {
      name: 'read hello',
      toolId: 'workspace.read_file',
      input: { path: 'hello.txt' },
    });
    expect(check.resultStatus).toBe('passed');
    expect(check.status).toBe('succeeded');
    const fresh = await service.getRun(run.id);
    expect(fresh.checks).toHaveLength(1);
    expect(fresh.checks[0].artifactIds.length).toBeGreaterThan(0);
  });

  it('marks failing commands as failed checks', async () => {
    const run = await service.createRun({ goal: 'failing check' });
    const check = await service.runCheck(run.id, {
      toolId: 'runner.exec',
      input: { command: 'node', args: ['-e', 'process.exit(3)'] },
    });
    expect(check.resultStatus).toBe('failed');
    expect(check.exitCode).toBe(3);
  });

  it('rejects invalid tool input before execution', async () => {
    const run = await service.createRun({ goal: 'bad input' });
    await expect(
      service.runCheck(run.id, { toolId: 'workspace.read_file', input: { nope: true } }),
    ).rejects.toThrow();
  });

  it('blocks path escape in workspace tools', async () => {
    await service.createRun({ goal: 'escape attempt' });
    await expect(
      service.executeToolDirect('workspace.read_file', { path: '../outside.txt' }),
    ).rejects.toThrow();
  });

  it('captures proof from a read tool with artifact', async () => {
    const run = await service.createRun({ goal: 'proof' });
    const proof = await service.addProof(run.id, {
      kind: 'health',
      environment: 'local',
      toolId: 'workspace.read_file',
      input: { path: 'hello.txt' },
      target: 'hello.txt',
    });
    expect(proof.status).toBe('passed');
    expect(proof.artifactIds).toHaveLength(1);
  });
});

describe('approval gate', () => {
  it('blocks remote mutation until approved, then executes via dispatcher', async () => {
    const run = await service.createRun({ goal: 'deploy staging' });
    const approval = await service.requestApproval(run.id, {
      environment: 'staging',
      summary: 'Apply terraform staging plan',
      toolId: 'terraform.apply',
      input: { cwd: 'infra', vars: { env: 'staging' } },
    });
    expect(approval.decision).toBe('pending');
    expect(approval.fingerprint).toMatch(/^[a-f0-9]{64}$/);

    await expect(service.executeApprovedAction(run.id, approval.id)).rejects.toThrow(/approval is pending/);

    await service.decideApproval(run.id, approval.id, { decision: 'approved', approver: 'bob' });
    const action = await service.executeApprovedAction(run.id, approval.id, { actor: 'bob' });
    expect(action.status).toBe('succeeded');
    expect(action.approvalId).toBe(approval.id);
    expect(action.rollback).toBeTruthy();

    const fresh = await service.getRun(run.id);
    const recorded = fresh.actions[0];
    expect(recorded.input['cwd']).toBe('infra');
    expect((recorded.output as ShellCommandResult).stdout).toBe('fake-devops-output');
  });

  it('denied approvals cannot execute', async () => {
    const run = await service.createRun({ goal: 'deploy staging' });
    const approval = await service.requestApproval(run.id, {
      environment: 'prod',
      summary: 'Destroy prod',
      toolId: 'terraform.destroy',
      input: { cwd: 'infra' },
    });
    await service.decideApproval(run.id, approval.id, { decision: 'denied', approver: 'bob', note: 'no' });
    await expect(service.executeApprovedAction(run.id, approval.id)).rejects.toThrow(/approval is denied/);
  });

  it('refuses approval requests for non-remote-mutate tools', async () => {
    const run = await service.createRun({ goal: 'x' });
    await expect(
      service.requestApproval(run.id, {
        environment: 'local',
        summary: 'read a file',
        toolId: 'workspace.read_file',
        input: { path: 'hello.txt' },
      }),
    ).rejects.toThrow(/only remote-mutate/);
  });
});

describe('completion evidence', () => {
  it('cannot complete without evidence', async () => {
    const run = await service.createRun({ goal: 'nothing' });
    await expect(service.completeRun(run.id)).rejects.toThrow(/no passing/);
  });

  it('completes with recorded evidence and summary', async () => {
    const run = await service.createRun({ goal: 'done' });
    await service.runCheck(run.id, { toolId: 'workspace.read_file', input: { path: 'hello.txt' } });
    const completed = await service.completeRun(run.id, 'verified');
    expect(completed.status).toBe('completed');
    expect(completed.completion?.evidenceIds.length).toBe(1);
  });
});

describe('universal runner', () => {
  it('captures stdout, exit code, and duration', async () => {
    const runner = new UniversalRunner({ defaultTimeoutMs: 10_000 });
    const result = await runner.exec({ command: 'node', args: ['-e', 'console.log("ok")'] });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('ok');
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('rejects destructive commands', async () => {
    const runner = new UniversalRunner();
    await expect(runner.exec({ command: 'node', args: ['-e', 'rm -rf /'] })).rejects.toThrow();
  });
});

describe('store artifacts', () => {
  it('writes and hashes artifacts inside the run directory', async () => {
    const store = new LifecycleRunStore(root);
    const run = await service.createRun({ goal: 'artifacts' });
    const ref = await store.writeArtifact(run.id, 'report.json', '{"a":1}', 'report', 'application/json');
    expect(ref.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(ref.path).toContain(run.id);
    const onDisk = readFileSync(join(root, ref.path), 'utf8');
    expect(onDisk).toBe('{"a":1}');
  });
});
