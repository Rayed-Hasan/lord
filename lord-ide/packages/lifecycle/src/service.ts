// LORD IDE — Lifecycle run service (@lord/lifecycle)
// Persists one inspectable run per unit of work: change evidence → typed checks
// → approval-gated remote mutation → post-deploy proof. All tool execution goes
// through the typed catalog: schema-validated inputs, structured argv, timeouts,
// cancellation, and captured artifacts. No agent-facing raw shell strings.

import { randomBytes, randomUUID } from 'crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';
import {
  analyzeGraphImpact,
  getOrRefreshDevOpsGraph,
  resolvePathInsideRoot,
  type ImpactAnalysis,
} from '@lord/core';
import { executeDevOpsAction, type CommandExecutor } from '@lord/devops';
import { parse as parseYaml } from 'yaml';
import { TOOL_CATALOG, toolContract } from './catalog.js';
import {
  LifecyclePolicyError,
  computeApprovalFingerprint,
  evaluateCompletionRequirements,
  evaluateExecutionPolicy,
  redactSecretValues,
  redactSecrets,
  signApprovalDecision,
  verifyApprovalProof,
  type ExecutionPolicyContext,
} from './policy.js';
import { UniversalRunner, RunnerCancelledError, type ExecResult } from './runner.js';
import { validateToolInput } from './schema.js';
import { LifecycleRunStore } from './store.js';
import type {
  ApprovalDecision,
  ApprovalProof,
  ChangeEvidence,
  CommandSpec,
  LifecycleApproval,
  LifecycleCheck,
  LifecycleProof,
  LifecycleRun,
  LifecycleRunType,
  PlannedMutation,
  ToolInvocationRecord,
} from './types.js';
import type { ToolContract } from './catalog.js';

export interface LifecycleServiceOptions {
  runner?: UniversalRunner;
  /** DevOps executor transport. Defaults to the shared UniversalRunner. */
  executor?: CommandExecutor;
  store?: LifecycleRunStore;
  now?: () => number;
  /** Host-only HMAC secret used to sign and verify human approval proofs. */
  approvalSecret?: string | Buffer;
}

export interface CreateRunInput {
  goal: string;
  title?: string | undefined;
  actor?: string | undefined;
  runType?: LifecycleRunType | undefined;
}

export interface CaptureChangeInput {
  summary?: string | undefined;
  diagnostics?: ChangeEvidence['diagnostics'] | undefined;
  proposedEdits?: ChangeEvidence['proposedEdits'] | undefined;
  notes?: string[] | undefined;
  includeDiff?: boolean | undefined;
}

export interface RunCheckInput {
  name?: string | undefined;
  kind?: LifecycleCheck['kind'] | undefined;
  toolId: string;
  input?: Record<string, unknown> | undefined;
  timeoutMs?: number | undefined;
  actor?: string | undefined;
  unattended?: boolean | undefined;
  localWriteApproved?: boolean | undefined;
}

export interface RequestApprovalInput {
  environment: string;
  summary: string;
  toolId: string;
  input?: Record<string, unknown> | undefined;
  blastRadius?: string | undefined;
  rollback?: string | undefined;
  approver?: string | undefined;
  expiresInMs?: number | undefined;
}

export interface DecideApprovalInput {
  decision: 'approved' | 'denied';
  approver?: string | undefined;
  proof?: ApprovalProof | undefined;
  note?: string | undefined;
}

export interface AddProofInput {
  kind: LifecycleProof['kind'];
  environment: string;
  toolId: string;
  input?: Record<string, unknown> | undefined;
  target?: string | undefined;
  summary?: string | undefined;
  comparison?: LifecycleProof['comparison'] | undefined;
}

interface ToolCallOutcome {
  output: unknown;
  command?: CommandSpec;
  exitCode?: number;
  durationMs?: number;
  timedOut?: boolean;
  cancelled?: boolean;
  error?: string;
}

const MAX_DIFF_CHARS = 200_000;
const MAX_PROOF_DATA_CHARS = 100_000;

function truncateText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n[LORD] truncated at ${max} chars` : text;
}

function summarizeOutput(output: unknown): string {
  try {
    const text = typeof output === 'string' ? output : JSON.stringify(output);
    return truncateText(text ?? String(output), 500).replace(/\s+/g, ' ').trim();
  } catch {
    return String(output).slice(0, 500);
  }
}

export class LifecycleService {
  public readonly workspaceRoot: string;
  public readonly store: LifecycleRunStore;
  private readonly runner: UniversalRunner;
  private readonly executor: CommandExecutor;
  private readonly now: () => number;
  private readonly controllers = new Map<string, AbortController>();
  private approvalSecret?: Buffer;

  constructor(workspaceRoot: string, options: LifecycleServiceOptions = {}) {
    this.workspaceRoot = resolve(workspaceRoot);
    this.store = options.store ?? new LifecycleRunStore(this.workspaceRoot);
    this.runner = options.runner ?? new UniversalRunner();
    this.now = options.now ?? (() => Date.now());
    if (options.approvalSecret) {
      this.approvalSecret = Buffer.isBuffer(options.approvalSecret)
        ? options.approvalSecret
        : Buffer.from(options.approvalSecret, 'utf8');
    }
    this.executor =
      options.executor ??
      ({
        exec: (command: string, args: string[], opts?: { cwd?: string }) =>
          this.runner.exec({ command, args, cwd: opts?.cwd }),
      } satisfies CommandExecutor);
  }

  private async getApprovalSecret(): Promise<Buffer> {
    if (this.approvalSecret) return this.approvalSecret;
    const secretFile = join(this.store.rootDir, '.approval-secret');
    try {
      const existing = await readFile(secretFile, 'utf8');
      const buf = Buffer.from(existing.trim(), 'hex');
      if (buf.length >= 16) {
        this.approvalSecret = buf;
        return buf;
      }
    } catch {
      // generate below
    }
    await this.store.ensure();
    const generated = randomBytes(32);
    await writeFile(secretFile, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 }).catch(() => {});
    this.approvalSecret = generated;
    return generated;
  }

  /**
   * Host-only helper to create a cryptographic human approval proof for a
   * pending approval. Never expose this to untrusted agents.
   */
  public async createApprovalProof(
    runId: string,
    approvalId: string,
    decision: Extract<ApprovalDecision, 'approved' | 'denied'>,
    principal: string,
  ): Promise<ApprovalProof> {
    const run = await this.getRun(runId);
    const approval = run.approvals.find((a) => a.id === approvalId);
    if (!approval) throw new Error(`Approval not found: ${approvalId}`);
    const secret = await this.getApprovalSecret();
    return signApprovalDecision(secret, run.id, approval, decision, principal);
  }

  // ─── Run lifecycle ────────────────────────────────────────────────────────

  public async createRun(input: CreateRunInput): Promise<LifecycleRun> {
    const goal = input.goal?.trim();
    if (!goal) throw new Error('Lifecycle run requires a goal');
    const now = this.now();
    const run: LifecycleRun = {
      id: `run-${now.toString(36)}-${randomUUID().slice(0, 8)}`,
      title: input.title?.trim() || goal.slice(0, 80),
      goal,
      runType: input.runType ?? 'generic',
      status: 'draft',
      workspaceRoot: this.workspaceRoot,
      actor: input.actor ?? 'developer',
      createdAt: now,
      updatedAt: now,
      change: {
        goal,
        workspace: { root: this.workspaceRoot, dirty: false },
        diffs: [],
        diagnostics: [],
        proposedEdits: [],
        notes: [],
      },
      checks: [],
      approvals: [],
      actions: [],
      proof: [],
      artifacts: [],
    };
    await this.store.save(run);
    return run;
  }

  public async getRun(runId: string): Promise<LifecycleRun> {
    const run = await this.store.load(runId);
    if (!run) throw new Error(`Lifecycle run not found: ${runId}`);
    return run;
  }

  public async listRuns(limit = 100) {
    return this.store.list(limit);
  }

  public async captureChange(runId: string, input: CaptureChangeInput = {}): Promise<LifecycleRun> {
    const run = await this.getRun(runId);
    const git = await this.gitEvidence();
    const change: ChangeEvidence = {
      goal: run.goal,
      summary: input.summary,
      workspace: {
        root: this.workspaceRoot,
        branch: git.branch,
        head: git.head,
        dirty: git.dirty,
      },
      diffs: input.includeDiff === false ? [] : await this.diffEvidence(run.id),
      diagnostics: input.diagnostics ?? [],
      proposedEdits: input.proposedEdits ?? [],
      notes: input.notes ?? [],
      capturedAt: this.now(),
    };
    run.change = change;
    if (run.status === 'draft') run.status = 'active';
    run.updatedAt = this.now();
    await this.store.save(run);
    return run;
  }

  // ─── Graph-driven recommendations ─────────────────────────────────────────

  public async recommendChecks(runId: string, changedFiles?: string[]): Promise<ImpactAnalysis> {
    const run = await this.getRun(runId);
    const files = changedFiles && changedFiles.length > 0
      ? changedFiles
      : run.change.diffs.map((d) => d.path);
    const graph = await getOrRefreshDevOpsGraph(this.workspaceRoot);
    const analysis = analyzeGraphImpact(graph, files);
    const artifact = await this.store.writeArtifact(
      run.id,
      'recommendations.json',
      JSON.stringify(analysis, null, 2),
      'report',
      'application/json',
    );
    run.artifacts.push(artifact);
    run.updatedAt = this.now();
    await this.store.save(run);
    return analysis;
  }

  // ─── Checks ───────────────────────────────────────────────────────────────

  public async runCheck(runId: string, input: RunCheckInput): Promise<LifecycleCheck> {
    const run = await this.getRun(runId);
    const contract = this.requireContract(input.toolId);
    const actor = input.actor ?? run.actor;
    const { validatedInput } = this.enforcePolicy(contract, input.input ?? {}, {
      mode: 'check',
      actor,
      unattended: input.unattended,
      localWriteApproved: input.localWriteApproved,
      now: this.now(),
    });
    const check: LifecycleCheck = {
      ...(await this.baseInvocation(run, 'check', contract, validatedInput, actor)),
      name: input.name ?? contract.title,
      kind: input.kind ?? contract.checkKind ?? 'other',
      resultStatus: 'running',
    };
    run.checks.push(check);
    run.updatedAt = this.now();
    await this.store.save(run);

    const outcome = await this.executeRecorded(run, check, contract, validatedInput, input.timeoutMs);
    if (outcome.cancelled) {
      check.status = 'cancelled';
      check.resultStatus = 'skipped';
    } else {
      const failed = outcome.error !== undefined || (outcome.exitCode !== undefined && outcome.exitCode !== 0);
      check.status = failed ? 'failed' : 'succeeded';
      check.resultStatus = failed ? 'failed' : 'passed';
    }
    await this.finishInvocation(run, check, outcome);
    return check;
  }

  // ─── Approval + remote mutation ───────────────────────────────────────────

  public async requestApproval(runId: string, input: RequestApprovalInput): Promise<LifecycleApproval> {
    const run = await this.getRun(runId);
    const contract = this.requireContract(input.toolId);
    if (contract.risk !== 'remote-mutate') {
      throw new LifecyclePolicyError(
        'APPROVAL_NOT_NEEDED',
        `${contract.id} is ${contract.risk}; only remote-mutate tools require approval`,
      );
    }
    const toolInput = validateToolInput(contract.inputSchema, input.input ?? {});
    const mutation: PlannedMutation = {
      environment: input.environment.trim(),
      toolId: contract.id,
      action: contract.title,
      summary: input.summary.trim(),
      input: toolInput,
      blastRadius: input.blastRadius,
      rollback: input.rollback ?? contract.rollbackHint,
    };
    if (!mutation.environment) throw new Error('Approval requires a target environment');
    if (!mutation.summary) throw new Error('Approval requires a mutation summary');
    const fingerprint = computeApprovalFingerprint(mutation.toolId, mutation.environment, mutation.input);
    const approval: LifecycleApproval = {
      id: `appr-${randomUUID().slice(0, 8)}`,
      fingerprint,
      challenge: randomBytes(16).toString('hex'),
      mutation,
      requestedBy: run.actor,
      requestedAt: this.now(),
      decision: 'pending',
      expiresAt: input.expiresInMs ? this.now() + input.expiresInMs : undefined,
    };
    run.approvals.push(approval);
    run.status = 'awaiting-approval';
    run.updatedAt = this.now();
    await this.store.save(run);
    return approval;
  }

  public async decideApproval(runId: string, approvalId: string, input: DecideApprovalInput): Promise<LifecycleApproval> {
    const run = await this.getRun(runId);
    const approval = run.approvals.find((a) => a.id === approvalId);
    if (!approval) throw new Error(`Approval not found: ${approvalId}`);
    if (approval.decision !== 'pending') throw new Error(`Approval already ${approval.decision}`);
    const now = this.now();
    if (approval.expiresAt && approval.expiresAt < now) {
      approval.decision = 'expired';
      approval.decidedAt = now;
      run.updatedAt = now;
      await this.store.save(run);
      throw new LifecyclePolicyError('APPROVAL_EXPIRED', 'Approval request has expired');
    }
    const secret = await this.getApprovalSecret();
    const verification = verifyApprovalProof(secret, run.id, approval, input.decision, input.proof, now);
    approval.decision = input.decision;
    approval.approver = verification.principal;
    approval.verification = verification;
    approval.decidedAt = now;
    approval.note = input.note ? redactSecrets(input.note) : undefined;
    run.updatedAt = now;
    await this.refreshStatus(run);
    await this.store.save(run);
    return approval;
  }

  /** Execute an approved remote mutation. Fails closed unless verified human approval matches exact tool, env, and input. */
  public async executeApprovedAction(
    runId: string,
    approvalId: string,
    options: { actor?: string; timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<LifecycleRun['actions'][number]> {
    const run = await this.getRun(runId);
    const approval = run.approvals.find((a) => a.id === approvalId);
    if (!approval) throw new Error(`Approval not found: ${approvalId}`);
    const now = this.now();
    if (approval.decision === 'approved' && approval.expiresAt !== undefined && approval.expiresAt < now) {
      approval.decision = 'expired';
      run.updatedAt = now;
      await this.store.save(run);
    }
    const contract = this.requireContract(approval.mutation.toolId);
    const actor = options.actor ?? `approver:${approval.approver ?? 'unknown'}`;
    const { validatedInput } = this.enforcePolicy(contract, approval.mutation.input, {
      mode: 'action',
      actor,
      approval,
      now,
    });
    const action = await this.baseInvocation(
      run,
      'action',
      contract,
      validatedInput,
      actor,
    );
    action.approvalId = approval.id;
    action.rollback = approval.mutation.rollback ?? contract.rollbackHint;
    action.command = this.previewCommand(contract, validatedInput);
    run.actions.push(action);
    run.updatedAt = now;
    await this.store.save(run);

    const outcome = await this.executeRecorded(run, action, contract, validatedInput, options.timeoutMs, options.signal);
    if (outcome.cancelled) action.status = 'cancelled';
    await this.finishInvocation(run, action, outcome);
    await this.refreshStatus(run);
    await this.store.save(run);
    return action;
  }

  // ─── Proof ────────────────────────────────────────────────────────────────

  public async addProof(runId: string, input: AddProofInput): Promise<LifecycleProof> {
    const run = await this.getRun(runId);
    const contract = this.requireContract(input.toolId);
    const { validatedInput } = this.enforcePolicy(contract, input.input ?? {}, {
      mode: 'proof',
      actor: run.actor,
      now: this.now(),
    });
    const proof: LifecycleProof = {
      id: `proof-${randomUUID().slice(0, 8)}`,
      kind: input.kind,
      environment: input.environment.trim(),
      target: input.target,
      status: 'pending',
      summary: input.summary ?? `${contract.title} evidence`,
      capturedAt: this.now(),
      artifactIds: [],
      comparison: input.comparison,
    };
    run.proof.push(proof);
    run.updatedAt = this.now();
    await this.store.save(run);

    const outcome = await this.executeTool(contract, validatedInput, { timeoutMs: contract.timeoutMs });
    const failed = outcome.error !== undefined || (outcome.exitCode !== undefined && outcome.exitCode !== 0);
    proof.status = outcome.cancelled ? 'skipped' : failed ? 'failed' : 'passed';
    proof.capturedAt = this.now();
    const safeOutput = redactSecretValues(outcome.output);
    const safeError = outcome.error ? redactSecrets(outcome.error) : undefined;
    proof.data = this.capProofData(safeOutput);
    if (safeError) proof.error = safeError;
    const artifact = await this.store.writeArtifact(
      run.id,
      `${proof.id}.json`,
      JSON.stringify(
        {
          toolId: contract.id,
          input: redactSecretValues(validatedInput),
          output: safeOutput,
          exitCode: outcome.exitCode,
          error: safeError,
        },
        null,
        2,
      ),
      'proof',
      'application/json',
    );
    proof.artifactIds.push(artifact.id);
    run.artifacts.push(artifact);
    await this.refreshStatus(run);
    await this.store.save(run);
    return proof;
  }

  public async completeRun(runId: string, summary?: string): Promise<LifecycleRun> {
    const run = await this.getRun(runId);
    if (run.status === 'cancelled' || run.status === 'completed') return run;
    const pendingApprovals = run.approvals.filter((a) => a.decision === 'pending');
    if (pendingApprovals.length > 0) {
      throw new LifecyclePolicyError('PENDING_APPROVALS', 'Cannot complete: approvals still pending');
    }
    const running = [...run.checks, ...run.actions].filter((i) => i.status === 'running' || i.status === 'pending');
    if (running.length > 0) {
      throw new LifecyclePolicyError('INVOCATIONS_RUNNING', 'Cannot complete: tool invocations still running');
    }
    const evaluation = evaluateCompletionRequirements(run);
    if (!evaluation.ok) {
      throw new LifecyclePolicyError(
        'COMPLETION_REQUIREMENTS_NOT_MET',
        `Cannot complete ${run.runType ?? 'generic'} run: missing ${evaluation.missing.join('; ')}`,
      );
    }
    const failed = run.checks.filter((c) => c.resultStatus === 'failed').length;
    run.status = 'completed';
    run.completion = {
      completedAt: this.now(),
      runType: run.runType ?? 'generic',
      summary:
        summary ??
        `Completed ${run.runType ?? 'generic'} run with ${evaluation.evidenceIds.length} evidence item(s)${failed ? `, ${failed} failed check(s)` : ''}.`,
      evidenceIds: evaluation.evidenceIds,
      requirements: evaluation.requirements,
    };
    run.updatedAt = this.now();
    await this.store.save(run);
    return run;
  }

  public async cancelRun(runId: string): Promise<LifecycleRun> {
    const run = await this.getRun(runId);
    for (const record of [...run.checks, ...run.actions]) {
      if (record.status === 'running' || record.status === 'pending') {
        const controller = this.controllers.get(record.id);
        controller?.abort();
        this.controllers.delete(record.id);
      }
    }
    run.status = 'cancelled';
    run.updatedAt = this.now();
    await this.store.save(run);
    return run;
  }

  // ─── Tool catalog / direct execution ──────────────────────────────────────

  public listTools() {
    return TOOL_CATALOG.map((t) => ({
      id: t.id,
      title: t.title,
      risk: t.risk,
      description: t.description,
      category: t.category,
      timeoutMs: t.timeoutMs,
      cancellable: t.cancellable,
      requiresWorkspace: t.requiresWorkspace,
      inputSchema: t.inputSchema,
    }));
  }

  public async executeToolDirect(
    toolId: string,
    input: Record<string, unknown> = {},
    options: {
      timeoutMs?: number;
      signal?: AbortSignal;
      actor?: string;
      unattended?: boolean;
      localWriteApproved?: boolean;
    } = {},
  ): Promise<{ output: unknown; exitCode?: number }> {
    const contract = this.requireContract(toolId);
    const { validatedInput } = this.enforcePolicy(contract, input, {
      mode: 'direct',
      actor: options.actor ?? 'developer',
      unattended: options.unattended,
      localWriteApproved: options.localWriteApproved,
      now: this.now(),
    });
    const outcome = await this.executeTool(contract, validatedInput, options);
    if (outcome.error) throw new Error(redactSecrets(outcome.error));
    if (outcome.cancelled) throw new RunnerCancelledError();
    return { output: redactSecretValues(outcome.output), exitCode: outcome.exitCode };
  }

  // ─── Internals ────────────────────────────────────────────────────────────

  private enforcePolicy(
    contract: ToolContract,
    rawInput: Record<string, unknown>,
    context: ExecutionPolicyContext,
  ): { validatedInput: Record<string, unknown> } {
    const validatedInput = validateToolInput(contract.inputSchema, rawInput);
    evaluateExecutionPolicy(contract, validatedInput, context);
    return { validatedInput };
  }

  private requireContract(toolId: string): ToolContract {
    const contract = toolContract(toolId);
    if (!contract) throw new Error(`Unknown lifecycle tool: ${toolId}`);
    return contract;
  }

  private async baseInvocation(
    run: LifecycleRun,
    stage: 'check' | 'action' | 'proof',
    contract: ToolContract,
    input: Record<string, unknown>,
    actor = run.actor,
  ): Promise<ToolInvocationRecord> {
    return {
      id: `${stage}-${randomUUID().slice(0, 8)}`,
      stage,
      toolId: contract.id,
      risk: contract.risk,
      status: 'pending' as const,
      actor,
      input: redactSecretValues(input),
      artifactIds: [] as string[],
      startedAt: this.now(),
    };
  }

  private async executeRecorded(
    run: LifecycleRun,
    record: LifecycleRun['checks'][number] | LifecycleRun['actions'][number],
    contract: ToolContract,
    input: Record<string, unknown>,
    timeoutMs?: number | undefined,
    signal?: AbortSignal,
  ) {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });
    this.controllers.set(record.id, controller);
    record.status = 'running';
    record.startedAt = this.now();
    try {
      const outcome = await this.executeTool(contract, input, {
        timeoutMs: timeoutMs ?? contract.timeoutMs,
        signal: controller.signal,
      });
      return { ...outcome, error: outcome.error };
    } catch (err) {
      return {
        output: undefined,
        exitCode: undefined,
        error: err instanceof Error ? err.message : String(err),
        cancelled: err instanceof RunnerCancelledError,
      };
    } finally {
      signal?.removeEventListener('abort', onExternalAbort);
      this.controllers.delete(record.id);
    }
  }

  private async finishInvocation(
    run: LifecycleRun,
    record: LifecycleRun['checks'][number] | LifecycleRun['actions'][number],
    outcome: { output?: unknown; command?: CommandSpec; exitCode?: number; durationMs?: number; error?: string; cancelled?: boolean },
  ): Promise<void> {
    record.finishedAt = this.now();
    record.durationMs = record.startedAt ? record.finishedAt - record.startedAt : undefined;
    const safeOutput = outcome.output !== undefined ? redactSecretValues(outcome.output) : undefined;
    const safeError = outcome.error !== undefined ? redactSecrets(outcome.error) : undefined;
    record.output = safeOutput;
    record.outputSummary = summarizeOutput(safeOutput ?? safeError);
    record.exitCode = outcome.exitCode;
    record.error = safeError;
    if (outcome.command) record.command = redactSecretValues(outcome.command);

    const jsonArtifact = await this.store.writeArtifact(
      run.id,
      `${record.id}.json`,
      JSON.stringify(
        {
          toolId: record.toolId,
          actor: record.actor,
          command: record.command,
          input: record.input,
          output: safeOutput,
          exitCode: outcome.exitCode,
          error: safeError,
          durationMs: record.durationMs,
        },
        null,
        2,
      ),
      'json',
      'application/json',
    );
    record.artifactIds.push(jsonArtifact.id);
    run.artifacts.push(jsonArtifact);

    const outObj = (safeOutput && typeof safeOutput === 'object' ? safeOutput : null) as Record<string, unknown> | null;
    if (record.command && outObj && (typeof outObj['stdout'] === 'string' || typeof outObj['stderr'] === 'string')) {
      const logArtifact = await this.store.writeCommandLog(run.id, record.id, {
        command: [record.command.command, ...(record.command.args ?? [])].join(' '),
        stdout: String(outObj['stdout'] ?? ''),
        stderr: String(outObj['stderr'] ?? safeError ?? ''),
        exitCode: outcome.exitCode ?? (safeError ? 1 : 0),
        durationMs: record.durationMs ?? 0,
      });
      record.artifactIds.push(logArtifact.id);
      run.artifacts.push(logArtifact);
    }

    if (outcome.cancelled || record.status === 'cancelled') {
      record.status = 'cancelled';
      if ('resultStatus' in record) record.resultStatus = 'skipped';
      run.updatedAt = this.now();
      await this.store.save(run);
      return;
    }
    const failed = (outcome.exitCode !== undefined && outcome.exitCode !== 0) || outcome.error !== undefined;
    record.status = failed ? 'failed' : 'succeeded';
    if ('resultStatus' in record) record.resultStatus = failed ? 'failed' : 'passed';
    run.updatedAt = this.now();
    await this.store.save(run);
  }

  private async executeTool(
    contract: ToolContract,
    input: Record<string, unknown>,
    options: { timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<ToolCallOutcome & { error?: string; cancelled?: boolean }> {
    const timeoutMs = options.timeoutMs ?? contract.timeoutMs;
    try {
      return await this.dispatch(contract, input, timeoutMs, options.signal);
    } catch (err) {
      if (err instanceof RunnerCancelledError) {
        return { output: undefined, error: 'Cancelled', cancelled: true };
      }
      return { output: undefined, error: err instanceof Error ? err.message : String(err) };
    }
  }

  private async dispatch(
    contract: ToolContract,
    input: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<ToolCallOutcome> {
    const id = contract.id;
    const root = this.workspaceRoot;

    // ── Workspace file tools ──────────────────────────────────────────────
    if (id === 'workspace.read_file') {
      const rel = String(input['path']);
      const file = resolvePathInsideRoot(root, rel);
      const maxChars = Math.min(Number(input['maxChars'] ?? 50_000), 200_000);
      const content = await readFile(file, 'utf8');
      return {
        output: { path: rel, content: truncateText(content, maxChars), truncated: content.length > maxChars },
      };
    }
    if (id === 'workspace.list_dir') {
      const rel = String(input['path'] ?? '.');
      const dir = resolvePathInsideRoot(root, rel);
      const entries = await readdir(dir, { withFileTypes: true });
      return {
        output: {
          path: rel,
          entries: entries.slice(0, 2000).map((e) => ({ name: e.name, type: e.isDirectory() ? 'dir' : e.isFile() ? 'file' : 'other' })),
        },
      };
    }
    if (id === 'workspace.search') {
      const query = String(input['query']);
      const limit = Math.min(Number(input['limit'] ?? 50), 200);
      const matches = await this.searchWorkspace(query, limit);
      return { output: { query, matches } };
    }
    if (id === 'workspace.apply_edit') {
      const rel = String(input['path']);
      const file = resolvePathInsideRoot(root, rel);
      await mkdir(dirname(file), { recursive: true });
      const content = String(input['content'] ?? '');
      await writeFile(file, content, 'utf8');
      return { output: { path: rel, bytes: Buffer.byteLength(content, 'utf8') } };
    }

    // ── Git evidence ──────────────────────────────────────────────────────
    if (id === 'git.status') {
      const status = await this.runner.exec({
        command: 'git',
        args: ['status', '--porcelain=v1', '-b'],
        cwd: root,
        timeoutMs,
        signal,
      });
      const head = await this.runner.exec({
        command: 'git',
        args: ['rev-parse', 'HEAD'],
        cwd: root,
        timeoutMs: Math.min(timeoutMs, 15_000),
        signal,
      });
      return {
        output: {
          porcelain: status.stdout,
          head: head.exitCode === 0 ? head.stdout.trim() : undefined,
          notRepo: status.exitCode !== 0,
        },
        command: { command: 'git', args: ['status', '--porcelain=v1', '-b'], cwd: root },
        exitCode: status.exitCode,
        durationMs: status.durationMs + head.durationMs,
      };
    }
    if (id === 'git.diff') {
      const args = ['diff'];
      if (input['staged']) args.push('--staged');
      if (input['path']) args.push('--', String(input['path']));
      const result = await this.runner.exec({ command: 'git', args, cwd: root, timeoutMs, signal });
      return {
        output: { diff: truncateText(result.stdout, MAX_DIFF_CHARS), truncated: result.stdout.length > MAX_DIFF_CHARS },
        command: { command: 'git', args, cwd: root },
        exitCode: result.exitCode,
        durationMs: result.durationMs,
      };
    }

    // ── Universal runner ──────────────────────────────────────────────────
    if (id === 'runner.exec') {
      const cwd = input['cwd'] ? resolvePathInsideRoot(root, String(input['cwd'])) : root;
      const result = await this.runner.exec({
        id: `tool-${randomUUID().slice(0, 8)}`,
        command: String(input['command']),
        args: (input['args'] as string[] | undefined) ?? [],
        cwd,
        env: input['env'] as Record<string, string> | undefined,
        timeoutMs: Math.min(Number(input['timeoutMs'] ?? timeoutMs), 600_000),
        signal,
      });
      return {
        output: {
          exitCode: result.exitCode,
          stdout: truncateText(result.stdout, 100_000),
          stderr: truncateText(result.stderr, 50_000),
          durationMs: result.durationMs,
          timedOut: result.timedOut,
          cancelled: result.cancelled,
        },
        command: { command: String(input['command']), args: (input['args'] as string[] | undefined) ?? [], cwd },
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        timedOut: result.timedOut,
        cancelled: result.cancelled,
      };
    }

    // ── Docker / Compose (structured argv, no shell) ─────────────────────
    if (id.startsWith('docker.')) {
      return this.dispatchDocker(id, input, timeoutMs, signal);
    }

    // ── CI provider validation ───────────────────────────────────────────
    if (id === 'ci.github_actions.validate') {
      return this.validateGitHubActions(input);
    }

    // ── Everything else routes through @lord/devops dispatcher ───────────
    return this.dispatchDevOps(contract, input, timeoutMs);
  }

  private async dispatchDocker(
    id: string,
    input: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<ToolCallOutcome> {
    const root = this.workspaceRoot;
    const runArgv = async (args: string[], cwd = root): Promise<ExecResult> =>
      this.runner.exec({ command: 'docker', args, cwd, timeoutMs, signal });

    if (id === 'docker.build') {
      const args = ['build', '-t', String(input['tag'])];
      const dockerfile = input['dockerfile'] ? String(input['dockerfile']) : undefined;
      if (dockerfile) args.push('-f', dockerfile);
      if (input['target']) args.push('--target', String(input['target']));
      const buildArgs = input['buildArgs'] as Record<string, string> | undefined;
      for (const [k, v] of Object.entries(buildArgs ?? {})) args.push('--build-arg', `${k}=${v}`);
      args.push(String(input['context'] ?? '.'));
      const result = await runArgv(args, input['context'] ? resolvePathInsideRoot(root, String(input['context'])) : root);
      return this.shellOutcome(result, 'docker', args);
    }
    if (id === 'docker.compose_config' || id === 'docker.compose_up' || id === 'docker.compose_down') {
      const composeArgs = this.composeBaseArgs(input);
      let args: string[];
      if (id === 'docker.compose_config') {
        args = [...composeArgs, 'config'];
      } else if (id === 'docker.compose_up') {
        args = [...composeArgs, 'up'];
        if (input['detach'] !== false) args.push('--detach');
        for (const svc of (input['services'] as string[] | undefined) ?? []) args.push(svc);
      } else {
        const services = (input['services'] as string[] | undefined) ?? [];
        if (services.length > 0) {
          args = [...composeArgs, 'rm', '--stop', '--force', ...services];
        } else {
          args = [...composeArgs, 'down'];
          if (input['volumes']) args.push('--volumes');
        }
      }
      const result = await runArgv(args);
      return this.shellOutcome(result, 'docker', args);
    }
    if (id === 'docker.ps') {
      const args = ['ps', '--format', '{{json .}}'];
      if (input['all']) args.splice(1, 0, '--all');
      const result = await runArgv(args);
      return {
        output: { containers: this.parseJsonLines(result.stdout) },
        command: { command: 'docker', args, cwd: root },
        exitCode: result.exitCode,
        durationMs: result.durationMs,
      };
    }
    if (id === 'docker.logs') {
      const args = ['logs'];
      if (input['tail']) args.push('--tail', String(input['tail']));
      args.push(String(input['container']));
      const result = await runArgv(args);
      return {
        output: { logs: truncateText(result.stdout, 100_000) },
        command: { command: 'docker', args, cwd: root },
        exitCode: result.exitCode,
        durationMs: result.durationMs,
      };
    }
    if (id === 'docker.health') {
      const args = ['inspect', '--format', '{{json .State.Health}}', String(input['container'])];
      const result = await runArgv(args);
      let health: unknown = result.stdout.trim();
      try {
        health = JSON.parse(result.stdout.trim());
      } catch {
        // leave raw string
      }
      return {
        output: { container: input['container'], health },
        command: { command: 'docker', args, cwd: root },
        exitCode: result.exitCode,
        durationMs: result.durationMs,
      };
    }
    throw new Error(`Unhandled docker tool: ${id}`);
  }

  private composeBaseArgs(input: Record<string, unknown>): string[] {
    const args = ['compose'];
    const file = input['file'] ? String(input['file']) : undefined;
    const project = input['projectName'] ? String(input['projectName']) : undefined;
    if (project) args.push('--project-name', project);
    if (file) args.push('--file', file);
    return args;
  }

  private shellOutcome(result: ExecResult, command: string, args: string[]): ToolCallOutcome {
    return {
      output: {
        exitCode: result.exitCode,
        stdout: truncateText(result.stdout, 100_000),
        stderr: truncateText(result.stderr, 50_000),
        timedOut: result.timedOut,
        cancelled: result.cancelled,
      },
      command: { command, args, cwd: this.workspaceRoot },
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      timedOut: result.timedOut,
      cancelled: result.cancelled,
    };
  }

  private parseJsonLines(text: string): unknown[] {
    return text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return l;
        }
      });
  }

  private async validateGitHubActions(input: Record<string, unknown>): Promise<ToolCallOutcome> {
    const rel = String(input['path'] ?? '.github/workflows');
    const dir = resolvePathInsideRoot(this.workspaceRoot, rel);
    const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => /\.ya?ml$/i.test(f));
    const workflows: Array<{ file: string; valid: boolean; jobs: number; error?: string }> = [];
    for (const file of files) {
      try {
        const text = await readFile(join(dir, file), 'utf8');
        const doc = parseYaml(text) as Record<string, unknown> | null;
        const jobs = doc?.['jobs'];
        const jobCount = jobs && typeof jobs === 'object' ? Object.keys(jobs as object).length : 0;
        workflows.push({ file, valid: jobCount > 0, jobs: jobCount });
      } catch (err) {
        workflows.push({ file, valid: false, jobs: 0, error: err instanceof Error ? err.message : String(err) });
      }
    }
    const single = input['path'] && /\.ya?ml$/i.test(rel);
    return {
      output: {
        directory: rel,
        ok: single ? workflows.every((w) => w.valid) : files.length > 0 && workflows.every((w) => w.valid),
        workflows,
      },
    };
  }

  private async dispatchDevOps(
    contract: ToolContract,
    input: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<ToolCallOutcome> {
    void timeoutMs;
    const root = this.workspaceRoot;
    const absCwd = (rel?: unknown) =>
      rel ? resolvePathInsideRoot(root, String(rel)) : root;
    const started = this.now();

    const call = async (tool: Parameters<typeof executeDevOpsAction>[1]['tool'], action: string, params: Record<string, unknown>, cwd?: string) => {
      const output = await executeDevOpsAction(this.executor, { tool, action, cwd, params });
      return {
        output,
        command: { command: `devops:${tool}.${action}`, args: [], cwd },
        durationMs: this.now() - started,
      } satisfies ToolCallOutcome;
    };

    const id = contract.id;
    const str = (key: string) => (input[key] !== undefined ? String(input[key]) : undefined);
    const num = (key: string) => (input[key] !== undefined ? Number(input[key]) : undefined);
    const bool = (key: string) => (input[key] !== undefined ? Boolean(input[key]) : undefined);
    const strArr = (key: string) => input[key] as string[] | undefined;
    const strMap = (key: string) => input[key] as Record<string, string> | undefined;

    switch (id) {
      case 'terraform.init':
        return call('terraform', 'init', {
          binary: str('binary'), upgrade: bool('upgrade'), backendConfig: strArr('backendConfig'),
        }, absCwd(input['cwd']));
      case 'terraform.validate':
        return call('terraform', 'validate', { binary: str('binary') }, absCwd(input['cwd']));
      case 'terraform.plan':
        return call('terraform', 'plan', {
          binary: str('binary'), varFile: str('varFile'), vars: strMap('vars'), out: str('out'), destroy: bool('destroy'),
        }, absCwd(input['cwd']));
      case 'terraform.apply':
        return call('terraform', 'apply', {
          binary: str('binary'), planFile: str('planFile'), varFile: str('varFile'),
          vars: strMap('vars'), autoApprove: input['autoApprove'] !== false,
        }, absCwd(input['cwd']));
      case 'terraform.destroy':
        return call('terraform', 'destroy', {
          binary: str('binary'), varFile: str('varFile'), vars: strMap('vars'),
          autoApprove: input['autoApprove'] !== false,
        }, absCwd(input['cwd']));
      case 'terraform.outputs':
        return call('terraform', 'outputs', { binary: str('binary') }, absCwd(input['cwd']));

      case 'security.trivy_image':
        return call('security', 'trivyImage', { image: str('image'), severities: strArr('severities') }, root);
      case 'security.trivy_fs':
        return call('security', 'trivyFs', { targetPath: str('targetPath') ?? '.' }, root);
      case 'security.trivy_config':
        return call('security', 'trivyConfig', { targetPath: str('targetPath') ?? '.' }, root);
      case 'security.checkov':
        return call('security', 'checkov', { directory: str('directory') ?? '.' }, root);
      case 'security.syft_sbom':
        return call('security', 'syftSbom', { target: str('target'), format: str('format') }, root);

      case 'kubernetes.get_namespaces':
        return call('kubernetes', 'getNamespaces', {}, root);
      case 'kubernetes.get_pods':
        return call('kubernetes', 'getPods', { namespace: str('namespace') }, root);
      case 'kubernetes.get_pod_logs':
        return call('kubernetes', 'getPodLogs', {
          pod: str('pod'), namespace: str('namespace'), container: str('container'),
          tail: num('tail'), previous: bool('previous'),
        }, root);
      case 'kubernetes.apply_manifest':
        return call('kubernetes', 'applyManifest', {
          file: resolvePathInsideRoot(root, String(input['file'])), namespace: str('namespace'),
        }, root);

      case 'helm.template':
        return call('helm', 'template', {
          release: str('release'), chart: str('chart'), namespace: str('namespace'),
          valuesFiles: strArr('valuesFiles'), set: strMap('set'),
        }, root);
      case 'helm.upgrade':
        return call('helm', 'upgrade', {
          release: str('release'), chart: str('chart'), namespace: str('namespace'),
          valuesFiles: strArr('valuesFiles'), set: strMap('set'), version: str('version'),
        }, root);
      case 'helm.rollback':
        return call('helm', 'rollback', {
          release: str('release'), revision: num('revision') ?? 0, namespace: str('namespace'),
        }, root);

      case 'observability.prometheus_health':
        return call('prometheus', 'healthy', { baseUrl: str('baseUrl'), bearerToken: str('bearerToken') });
      case 'observability.prometheus_query':
        return call('prometheus', 'query', {
          baseUrl: str('baseUrl'), bearerToken: str('bearerToken'), query: str('query'), time: str('time'),
        });
      case 'observability.prometheus_targets':
        return call('prometheus', 'targets', { baseUrl: str('baseUrl'), bearerToken: str('bearerToken') });
      case 'observability.loki_labels':
        return call('observability', 'loki:labels', { baseUrl: str('baseUrl'), bearerToken: str('bearerToken') });
      case 'observability.loki_query': {
        const now = this.now();
        return call('observability', 'loki:queryRange', {
          baseUrl: str('baseUrl'), bearerToken: str('bearerToken'),
          logql: str('logql'), limit: num('limit'),
          start: str('start') ?? new Date(now - 3_600_000).toISOString(),
          end: str('end') ?? new Date(now).toISOString(),
        });
      }
    }
    throw new Error(`No dispatcher mapping for tool: ${id}`);
  }

  private previewCommand(contract: ToolContract, input: Record<string, unknown>): CommandSpec | undefined {
    if (contract.id === 'runner.exec') {
      return {
        command: String(input['command'] ?? ''),
        args: (input['args'] as string[] | undefined) ?? [],
        cwd: input['cwd'] ? String(input['cwd']) : this.workspaceRoot,
      };
    }
    return { command: `devops:${contract.id}`, args: [], cwd: this.workspaceRoot };
  }

  private async gitEvidence(): Promise<{ branch?: string; head?: string; dirty: boolean; porcelain: string }> {
    const status = await this.runner
      .exec({ command: 'git', args: ['status', '--porcelain=v1', '-b'], cwd: this.workspaceRoot, timeoutMs: 15_000 })
      .catch(() => null);
    const head = await this.runner
      .exec({ command: 'git', args: ['rev-parse', 'HEAD'], cwd: this.workspaceRoot, timeoutMs: 10_000 })
      .catch(() => null);
    const porcelain = status?.stdout ?? '';
    const branchLine = porcelain.split('\n').find((l) => l.startsWith('## '));
    const branch = branchLine ? (branchLine.slice(3).split('...')[0] ?? '').trim() : undefined;
    const dirtyLines = porcelain.split('\n').filter((l) => l && !l.startsWith('## '));
    return {
      branch,
      head: head && head.exitCode === 0 ? head.stdout.trim() : undefined,
      dirty: dirtyLines.length > 0,
      porcelain,
    };
  }

  private async diffEvidence(runId: string): Promise<ChangeEvidence['diffs']> {
    const status = await this.runner
      .exec({ command: 'git', args: ['status', '--porcelain=v1'], cwd: this.workspaceRoot, timeoutMs: 15_000 })
      .catch(() => null);
    if (!status || status.exitCode !== 0) return [];
    const diffs: ChangeEvidence['diffs'] = [];
    for (const line of status.stdout.split('\n').filter(Boolean).slice(0, 200)) {
      const path = line.slice(3).trim().replace(/^"|"$/g, '');
      if (!path) continue;
      diffs.push({ path, status: line.slice(0, 2).trim() || 'M' });
    }
    const diff = await this.runner
      .exec({ command: 'git', args: ['diff', '--stat'], cwd: this.workspaceRoot, timeoutMs: 15_000 })
      .catch(() => null);
    if (diff && diff.exitCode === 0 && diff.stdout.trim()) {
      const artifact = await this.store.writeArtifact(runId, 'working-tree.diffstat.txt', diff.stdout, 'diff');
      // attach stat summary to notes via artifact only; keep diffs list path-scoped
      void artifact;
    }
    return diffs;
  }

  private async searchWorkspace(query: string, limit: number) {
    const matches: Array<{ path: string; line: number; text: string }> = [];
    const skip = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'out', '.lord']);
    const walk = async (dir: string, rel: string): Promise<void> => {
      if (matches.length >= limit) return;
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (matches.length >= limit) return;
        if (skip.has(entry.name)) continue;
        const childRel = rel ? `${rel}/${entry.name}` : entry.name;
        const childAbs = join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(childAbs, childRel);
        } else if (entry.isFile()) {
          const info = await stat(childAbs).catch(() => null);
          if (!info || info.size > 1024 * 1024) continue;
          const text = await readFile(childAbs, 'utf8').catch(() => '');
          const lines = text.split('\n');
          for (let i = 0; i < lines.length && matches.length < limit; i++) {
            const lineText = lines[i];
            if (lineText !== undefined && lineText.includes(query)) {
              matches.push({ path: childRel, line: i + 1, text: truncateText(lineText, 300) });
            }
          }
        }
      }
    };
    await walk(this.workspaceRoot, '');
    return matches;
  }

  private capProofData(output: unknown): unknown {
    try {
      const text = JSON.stringify(output);
      if (text && text.length > MAX_PROOF_DATA_CHARS) {
        return { truncated: true, preview: text.slice(0, MAX_PROOF_DATA_CHARS) };
      }
      return output;
    } catch {
      return String(output).slice(0, MAX_PROOF_DATA_CHARS);
    }
  }

  private async refreshStatus(run: LifecycleRun): Promise<void> {
    if (run.status === 'completed' || run.status === 'cancelled') return;
    const pendingApproval = run.approvals.some((a) => a.decision === 'pending');
    const failedCheck = run.checks.some((c) => c.resultStatus === 'failed');
    const hasAction = run.actions.length > 0;
    const hasProof = run.proof.length > 0;
    if (pendingApproval) {
      run.status = 'awaiting-approval';
    } else if (failedCheck && !hasAction && !hasProof) {
      run.status = 'checks-failed';
    } else if (hasProof) {
      run.status = run.proof.every((p) => p.status === 'passed' || p.status === 'skipped') ? 'active' : 'failed';
    } else {
      run.status = 'active';
    }
  }
}

export type { ToolContract } from './catalog.js';
