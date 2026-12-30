// LORD IDE — Unified lifecycle execution policy, approval verification, and secret protection (@lord/lifecycle)
// Every lifecycle entry point (runCheck, executeToolDirect, executeApprovedAction,
// addProof, agent tools, and API routes) enforces policy through this module.

import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { basename } from 'path';
import type { ToolContract } from './catalog.js';
import { stableStringify } from './schema.js';
import type {
  ApprovalDecision,
  ApprovalProof,
  ApprovalVerification,
  CompletionRequirementCheck,
  LifecycleApproval,
  LifecycleExecutionMode,
  LifecycleRun,
  LifecycleRunType,
} from './types.js';

export class LifecyclePolicyError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'LifecyclePolicyError';
    this.code = code;
  }
}

export interface ExecutionPolicyContext {
  mode: LifecycleExecutionMode;
  actor: string;
  unattended?: boolean;
  localWriteApproved?: boolean;
  approval?: LifecycleApproval;
  now?: number;
}

const NON_HUMAN_PRINCIPALS = new Set([
  'agent',
  'ai',
  'anonymous',
  'auto',
  'automation',
  'bot',
  'ci-bot',
  'claude',
  'codex',
  'gemini',
  'gpt',
  'llm',
  'lord-agent',
  'machine',
  'nobody',
  'root-agent',
  'service',
  'system',
  'unknown',
]);

/**
 * Commands permitted to run unattended (e.g. by an agent in check/direct mode)
 * without explicit per-invocation local-write approval.
 */
export const UNATTENDED_SAFE_COMMANDS = new Set([
  'node',
  'npm',
  'pnpm',
  'yarn',
  'npx',
  'vitest',
  'jest',
  'pytest',
  'cargo',
  'go',
  'tsc',
  'eslint',
  'prettier',
  'git',
  'docker',
  'terraform',
  'tofu',
  'helm',
  'trivy',
  'checkov',
  'syft',
]);

const UNATTENDED_BLOCKED_GIT_SUBCOMMANDS = new Set([
  'push',
  'commit',
  'reset',
  'clean',
  'checkout',
  'rebase',
  'merge',
  'cherry-pick',
  'tag',
  'remote',
  'config',
]);

const UNATTENDED_BLOCKED_DOCKER_SUBCOMMANDS = new Set([
  'run',
  'exec',
  'rm',
  'rmi',
  'system',
  'volume',
  'network',
  'push',
  'login',
]);

const UNATTENDED_BLOCKED_TF_SUBCOMMANDS = new Set(['apply', 'destroy', 'import', 'state', 'taint', 'untaint']);

const UNATTENDED_BLOCKED_HELM_SUBCOMMANDS = new Set(['upgrade', 'install', 'uninstall', 'rollback', 'delete']);

export function isUnattendedActor(actor: string, explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  const norm = actor.trim().toLowerCase();
  return norm === 'agent' || norm.startsWith('agent:') || norm === 'automation' || norm === 'bot';
}

export function normalizeCommandName(command: string): string {
  return basename(command.trim())
    .toLowerCase()
    .replace(/\.(exe|cmd|bat)$/i, '');
}

export function isCommandAllowedUnattended(command: string, args: string[] = []): { allowed: boolean; reason?: string } {
  const base = normalizeCommandName(command);
  if (!UNATTENDED_SAFE_COMMANDS.has(base)) {
    return {
      allowed: false,
      reason: `Command "${base}" is not in the unattended allowlist and requires explicit user approval`,
    };
  }
  const firstArg = (args[0] ?? '').toLowerCase();
  if (base === 'git' && UNATTENDED_BLOCKED_GIT_SUBCOMMANDS.has(firstArg)) {
    return { allowed: false, reason: `git ${firstArg} is blocked in unattended mode` };
  }
  if (base === 'docker' && UNATTENDED_BLOCKED_DOCKER_SUBCOMMANDS.has(firstArg)) {
    return { allowed: false, reason: `docker ${firstArg} is blocked in unattended mode` };
  }
  if ((base === 'terraform' || base === 'tofu') && UNATTENDED_BLOCKED_TF_SUBCOMMANDS.has(firstArg)) {
    return { allowed: false, reason: `${base} ${firstArg} is blocked in unattended mode` };
  }
  if (base === 'helm' && UNATTENDED_BLOCKED_HELM_SUBCOMMANDS.has(firstArg)) {
    return { allowed: false, reason: `helm ${firstArg} is blocked in unattended mode` };
  }
  if (base === 'npm' || base === 'pnpm' || base === 'yarn') {
    if (firstArg === 'publish' || firstArg === 'login' || firstArg === 'adduser') {
      return { allowed: false, reason: `${base} ${firstArg} is blocked in unattended mode` };
    }
  }
  return { allowed: true };
}

export function computeApprovalFingerprint(
  toolId: string,
  environment: string,
  input: Record<string, unknown>,
): string {
  const payload = stableStringify({ toolId, environment, input });
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

export function isValidHumanPrincipal(principal: string): boolean {
  const trimmed = principal.trim();
  if (trimmed.length < 2 || trimmed.length > 128) return false;
  const lower = trimmed.toLowerCase();
  if (NON_HUMAN_PRINCIPALS.has(lower)) return false;
  if (/^(agent|bot|system|llm|ai)[:_-]/i.test(lower)) return false;
  return true;
}

function approvalSigningPayload(
  runId: string,
  approval: Pick<LifecycleApproval, 'id' | 'fingerprint' | 'challenge'>,
  decision: ApprovalDecision,
  principal: string,
): string {
  return `${runId}:${approval.id}:${approval.fingerprint}:${approval.challenge}:${decision}:${principal.trim()}`;
}

export function signApprovalDecision(
  secret: Buffer,
  runId: string,
  approval: Pick<LifecycleApproval, 'id' | 'fingerprint' | 'challenge'>,
  decision: Extract<ApprovalDecision, 'approved' | 'denied'>,
  principal: string,
): ApprovalProof {
  if (!isValidHumanPrincipal(principal)) {
    throw new LifecyclePolicyError(
      'INVALID_APPROVER_IDENTITY',
      `Approver identity "${principal}" is not a valid human principal`,
    );
  }
  const trimmed = principal.trim();
  const payload = approvalSigningPayload(runId, approval, decision, trimmed);
  const signature = createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  return {
    kind: 'hmac-sha256',
    principal: trimmed,
    signature,
    issuedAt: Date.now(),
  };
}

export function verifyApprovalProof(
  secret: Buffer,
  runId: string,
  approval: Pick<LifecycleApproval, 'id' | 'fingerprint' | 'challenge'>,
  decision: Extract<ApprovalDecision, 'approved' | 'denied'>,
  proof: ApprovalProof | undefined,
  now = Date.now(),
): ApprovalVerification {
  if (!proof || proof.kind !== 'hmac-sha256' || !proof.signature || !proof.principal) {
    throw new LifecyclePolicyError(
      'MISSING_APPROVAL_PROOF',
      'Approval decision requires a verified human approval proof; arbitrary approver names are rejected',
    );
  }
  if (!isValidHumanPrincipal(proof.principal)) {
    throw new LifecyclePolicyError(
      'INVALID_APPROVER_IDENTITY',
      `Approver identity "${proof.principal}" is not an authorized human principal`,
    );
  }
  const expectedHex = createHmac('sha256', secret)
    .update(approvalSigningPayload(runId, approval, decision, proof.principal), 'utf8')
    .digest('hex');

  const actualBuf = Buffer.from(proof.signature, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    throw new LifecyclePolicyError(
      'INVALID_APPROVAL_PROOF',
      'Approval proof signature verification failed',
    );
  }
  const proofDigest = createHash('sha256').update(proof.signature, 'utf8').digest('hex');
  return {
    verified: true,
    method: 'hmac-sha256',
    principal: proof.principal.trim(),
    verifiedAt: now,
    proofDigest,
  };
}

/**
 * Single shared execution policy gate used by runCheck, executeToolDirect,
 * executeApprovedAction, addProof, agent tools, and API routes.
 */
export function evaluateExecutionPolicy(
  contract: ToolContract,
  input: Record<string, unknown>,
  context: ExecutionPolicyContext,
): void {
  const now = context.now ?? Date.now();
  const unattended = isUnattendedActor(context.actor, context.unattended);

  if (context.mode === 'proof') {
    if (contract.risk !== 'read') {
      throw new LifecyclePolicyError(
        'PROOF_REQUIRES_READ',
        `${contract.id} has risk "${contract.risk}"; proof requires a read-only tool`,
      );
    }
    return;
  }

  if (contract.risk === 'remote-mutate') {
    if (context.mode !== 'action') {
      throw new LifecyclePolicyError(
        'REMOTE_MUTATE_BLOCKED',
        `${contract.id} is remote-mutate and cannot run in ${context.mode} mode; request and verify human approval first`,
      );
    }
    const approval = context.approval;
    if (!approval) {
      throw new LifecyclePolicyError(
        'APPROVAL_REQUIRED',
        `${contract.id} requires a verified approval record`,
      );
    }
    if (approval.decision !== 'approved') {
      throw new LifecyclePolicyError(
        'APPROVAL_NOT_APPROVED',
        `Remote mutation blocked: approval is ${approval.decision}`,
      );
    }
    if (approval.expiresAt !== undefined && approval.expiresAt < now) {
      throw new LifecyclePolicyError('APPROVAL_EXPIRED', 'Remote mutation blocked: approval has expired');
    }
    if (!approval.verification?.verified) {
      throw new LifecyclePolicyError(
        'APPROVAL_UNVERIFIED',
        'Remote mutation blocked: approval lacks verified human identity proof',
      );
    }
    if (approval.mutation.toolId !== contract.id) {
      throw new LifecyclePolicyError(
        'APPROVAL_TOOL_MISMATCH',
        `Approval is bound to ${approval.mutation.toolId}, not ${contract.id}`,
      );
    }
    const expectedFingerprint = computeApprovalFingerprint(
      contract.id,
      approval.mutation.environment,
      input,
    );
    if (
      approval.fingerprint !== expectedFingerprint ||
      stableStringify(approval.mutation.input) !== stableStringify(input)
    ) {
      throw new LifecyclePolicyError(
        'APPROVAL_FINGERPRINT_MISMATCH',
        'Remote mutation blocked: tool, environment, or input does not match the approved fingerprint',
      );
    }
    return;
  }

  if (contract.risk === 'local-write' && unattended && !context.localWriteApproved) {
    if (contract.id === 'runner.exec') {
      const cmd = String(input['command'] ?? '');
      const args = (input['args'] as string[] | undefined) ?? [];
      const check = isCommandAllowedUnattended(cmd, args);
      if (!check.allowed) {
        throw new LifecyclePolicyError('LOCAL_WRITE_APPROVAL_REQUIRED', check.reason!);
      }
      return;
    }
    throw new LifecyclePolicyError(
      'LOCAL_WRITE_APPROVAL_REQUIRED',
      `${contract.id} is a local-write tool and requires explicit user approval in unattended mode`,
    );
  }
}

export function evaluateCompletionRequirements(run: LifecycleRun): {
  ok: boolean;
  requirements: CompletionRequirementCheck[];
  evidenceIds: string[];
  missing: string[];
} {
  const runType: LifecycleRunType = run.runType ?? 'generic';
  const passedChecks = run.checks.filter((c) => c.resultStatus === 'passed');
  const failedChecks = run.checks.filter((c) => c.resultStatus === 'failed');
  const succeededActions = run.actions.filter(
    (a) =>
      a.status === 'succeeded' &&
      Boolean(a.approvalId) &&
      run.approvals.some((ap) => ap.id === a.approvalId && ap.decision === 'approved' && ap.verification?.verified),
  );
  const passedProofs = run.proof.filter((p) => p.status === 'passed');

  const requirements: CompletionRequirementCheck[] = [];

  if (runType === 'local-change') {
    const testEvidence = passedChecks.filter((c) => c.kind === 'test').map((c) => c.id);
    requirements.push({
      requirement: 'Passing test check',
      satisfied: testEvidence.length > 0,
      evidenceIds: testEvidence,
    });
    requirements.push({
      requirement: 'No failed checks',
      satisfied: failedChecks.length === 0,
      evidenceIds: [],
    });
  } else if (runType === 'staging-deploy') {
    const planEvidence = passedChecks.filter((c) => c.kind === 'plan').map((c) => c.id);
    const actionEvidence = succeededActions.map((a) => a.id);
    const healthEvidence = passedProofs
      .filter((p) => p.kind === 'health' || p.kind === 'deployment')
      .map((p) => p.id);
    requirements.push({
      requirement: 'Successful plan check',
      satisfied: planEvidence.length > 0,
      evidenceIds: planEvidence,
    });
    requirements.push({
      requirement: 'Approved remote action succeeded',
      satisfied: actionEvidence.length > 0,
      evidenceIds: actionEvidence,
    });
    requirements.push({
      requirement: 'Passing health or deployment proof',
      satisfied: healthEvidence.length > 0,
      evidenceIds: healthEvidence,
    });
  } else if (runType === 'production-deploy') {
    const planEvidence = passedChecks.filter((c) => c.kind === 'plan').map((c) => c.id);
    const verifyEvidence = passedChecks
      .filter((c) => c.kind === 'test' || c.kind === 'scan')
      .map((c) => c.id);
    const actionEvidence = succeededActions.map((a) => a.id);
    const healthEvidence = passedProofs
      .filter((p) => p.kind === 'health' || p.kind === 'deployment')
      .map((p) => p.id);
    requirements.push({
      requirement: 'Successful plan check',
      satisfied: planEvidence.length > 0,
      evidenceIds: planEvidence,
    });
    requirements.push({
      requirement: 'Passing test or security scan check',
      satisfied: verifyEvidence.length > 0,
      evidenceIds: verifyEvidence,
    });
    requirements.push({
      requirement: 'Approved remote action succeeded',
      satisfied: actionEvidence.length > 0,
      evidenceIds: actionEvidence,
    });
    requirements.push({
      requirement: 'Passing health or deployment proof',
      satisfied: healthEvidence.length > 0,
      evidenceIds: healthEvidence,
    });
  } else if (runType === 'security-audit') {
    const scanEvidence = passedChecks
      .filter((c) => c.kind === 'scan' || c.kind === 'sbom')
      .map((c) => c.id);
    requirements.push({
      requirement: 'Passing security scan or SBOM check',
      satisfied: scanEvidence.length > 0,
      evidenceIds: scanEvidence,
    });
    requirements.push({
      requirement: 'No failed security checks',
      satisfied: failedChecks.filter((c) => c.kind === 'scan' || c.kind === 'sbom').length === 0,
      evidenceIds: [],
    });
  } else {
    const allEvidence = [
      ...passedChecks.map((c) => c.id),
      ...succeededActions.map((a) => a.id),
      ...passedProofs.map((p) => p.id),
    ];
    requirements.push({
      requirement: 'At least one passing check, action, or proof',
      satisfied: allEvidence.length > 0,
      evidenceIds: allEvidence,
    });
  }

  const missing = requirements.filter((r) => !r.satisfied).map((r) => r.requirement);
  const evidenceIds = Array.from(new Set(requirements.flatMap((r) => r.evidenceIds)));
  return {
    ok: missing.length === 0,
    requirements,
    evidenceIds,
    missing,
  };
}

// ─── Secret protection & redaction ───────────────────────────────────────────

const SECRET_KEY_PATTERN = /(token|secret|password|passwd|api[_-]?key|private[_-]?key|authorization|bearer|credential|session[_-]?key)/i;

const SECRET_VALUE_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16})\b/g,
  /(Bearer\s+)[A-Za-z0-9._~+/-]{12,}=*/gi,
  /((?:password|passwd|secret|api[_-]?key|token|bearerToken)\s*[:=]\s*["']?)([^\s"',;}{]{6,})/gi,
];

export function redactSecrets(text: string): string {
  let out = text;
  out = out.replace(SECRET_VALUE_PATTERNS[0]!, '[REDACTED_PRIVATE_KEY]');
  out = out.replace(SECRET_VALUE_PATTERNS[1]!, '[REDACTED_SECRET]');
  out = out.replace(SECRET_VALUE_PATTERNS[2]!, '$1[REDACTED]');
  out = out.replace(SECRET_VALUE_PATTERNS[3]!, '$1[REDACTED]');
  return out;
}

export function redactSecretValues<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactSecrets(value) as T;
  if (Array.isArray(value)) return value.map((item) => redactSecretValues(item)) as T;
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_PATTERN.test(k) && v !== undefined && v !== null && v !== '') {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSecretValues(v);
      }
    }
    return out as T;
  }
  return value;
}

const SAFE_BASE_ENV_KEYS = new Set([
  'PATH',
  'PATHEXT',
  'HOME',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'TEMP',
  'TMP',
  'TMPDIR',
  'SYSTEMROOT',
  'COMSPEC',
  'WINDIR',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TERM',
  'COLORTERM',
  'FORCE_COLOR',
  'NO_COLOR',
  'NODE_ENV',
  'CI',
  'SHELL',
  'USER',
  'USERNAME',
  'LOGNAME',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'COMMONPROGRAMFILES',
  'NUMBER_OF_PROCESSORS',
  'OS',
  'PROCESSOR_ARCHITECTURE',
]);

const BLOCKED_INJECTION_ENV_KEYS = new Set([
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
  'DYLD_LIBRARY_PATH',
  'NODE_OPTIONS',
  'PYTHONINSPECT',
  'BASH_ENV',
  'ENV',
  'PATH',
]);

export function sanitizeProcessEnv(extraEnv?: Record<string, string>): Record<string, string> {
  const sanitized: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue;
    if (SAFE_BASE_ENV_KEYS.has(k.toUpperCase())) {
      sanitized[k] = v;
    }
  }
  if (extraEnv) {
    for (const [k, v] of Object.entries(extraEnv)) {
      if (BLOCKED_INJECTION_ENV_KEYS.has(k.toUpperCase())) {
        throw new LifecyclePolicyError(
          'BLOCKED_ENV_OVERRIDE',
          `Environment variable "${k}" cannot be overridden by tool input`,
        );
      }
      sanitized[k] = v;
    }
  }
  return sanitized;
}
