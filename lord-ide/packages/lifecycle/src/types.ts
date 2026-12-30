// LORD IDE — Lifecycle run domain types (@lord/lifecycle)
// One persisted run connects a workspace change to checks, an approved remote
// mutation, and post-deploy proof. The artifact is intentionally plain JSON so
// a second developer can inspect it without running LORD.

export type ToolRiskLevel = 'read' | 'local-write' | 'remote-mutate';
export type LifecycleStage = 'change' | 'checks' | 'approval-action' | 'proof';
export type LifecycleRunStatus =
  | 'draft'
  | 'active'
  | 'checks-failed'
  | 'awaiting-approval'
  | 'failed'
  | 'completed'
  | 'cancelled';

export type ToolInvocationStatus =
  | 'pending'
  | 'running'
  | 'awaiting-approval'
  | 'succeeded'
  | 'failed'
  | 'denied'
  | 'cancelled';

export type CheckStatus = 'pending' | 'running' | 'passed' | 'failed' | 'skipped' | 'blocked';
export type ProofStatus = 'pending' | 'passed' | 'failed' | 'skipped';
export type ApprovalDecision = 'pending' | 'approved' | 'denied' | 'expired';

export interface ArtifactRef {
  id: string;
  name: string;
  kind: 'log' | 'json' | 'diff' | 'report' | 'proof';
  path: string;
  mediaType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: number;
}

export interface CommandSpec {
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
}

export interface FileDiffEvidence {
  path: string;
  status: string;
  additions?: number;
  deletions?: number;
  diff?: string;
  diffArtifactId?: string;
}

export interface DiagnosticEvidence {
  source: string;
  severity: 'error' | 'warning' | 'info' | 'hint' | string;
  message: string;
  file?: string;
  line?: number;
  column?: number;
}

export interface ProposedEditEvidence {
  id: string;
  path: string;
  engine?: string;
  applied: boolean;
  originalHash?: string;
  proposedHash?: string;
}

export interface ChangeEvidence {
  goal: string;
  summary?: string;
  workspace: {
    root: string;
    branch?: string;
    head?: string;
    dirty: boolean;
  };
  diffs: FileDiffEvidence[];
  diagnostics: DiagnosticEvidence[];
  proposedEdits: ProposedEditEvidence[];
  notes: string[];
  capturedAt?: number;
}

export interface ToolInvocationRecord {
  id: string;
  stage: 'check' | 'action' | 'proof';
  toolId: string;
  risk: ToolRiskLevel;
  status: ToolInvocationStatus;
  actor: string;
  input: Record<string, unknown>;
  command?: CommandSpec;
  output?: unknown;
  outputSummary?: string;
  exitCode?: number;
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
  artifactIds: string[];
  error?: string;
  approvalId?: string;
  rollback?: string;
}

export interface LifecycleCheck extends ToolInvocationRecord {
  name: string;
  kind:
    | 'test'
    | 'browser'
    | 'scan'
    | 'sbom'
    | 'plan'
    | 'diagnostics'
    | 'ci'
    | 'build'
    | 'other';
  resultStatus: CheckStatus;
}

export interface PlannedMutation {
  environment: string;
  toolId: string;
  action: string;
  summary: string;
  input: Record<string, unknown>;
  command?: CommandSpec;
  blastRadius?: string;
  rollback?: string;
}

export interface LifecycleApproval {
  id: string;
  fingerprint: string;
  mutation: PlannedMutation;
  requestedBy: string;
  requestedAt: number;
  approver?: string;
  decision: ApprovalDecision;
  decidedAt?: number;
  note?: string;
  expiresAt?: number;
}

export interface LifecycleProof {
  id: string;
  kind: 'deployment' | 'health' | 'logs' | 'metrics' | 'comparison' | 'manual';
  environment: string;
  target?: string;
  status: ProofStatus;
  summary: string;
  capturedAt: number;
  data?: unknown;
  artifactIds: string[];
  comparison?: {
    before?: unknown;
    after?: unknown;
    notes?: string;
  };
}

export interface LifecycleCompletion {
  completedAt: number;
  summary: string;
  evidenceIds: string[];
}

export interface LifecycleRun {
  id: string;
  title: string;
  goal: string;
  status: LifecycleRunStatus;
  workspaceRoot: string;
  actor: string;
  createdAt: number;
  updatedAt: number;
  change: ChangeEvidence;
  checks: LifecycleCheck[];
  approvals: LifecycleApproval[];
  actions: ToolInvocationRecord[];
  proof: LifecycleProof[];
  artifacts: ArtifactRef[];
  completion?: LifecycleCompletion;
}

export interface LifecycleRunSummary {
  id: string;
  title: string;
  goal: string;
  status: LifecycleRunStatus;
  workspaceRoot: string;
  actor: string;
  createdAt: number;
  updatedAt: number;
  checkCount: number;
  failedChecks: number;
  pendingApprovals: number;
  actionCount: number;
  proofCount: number;
}

export interface ToolDescriptor {
  id: string;
  title: string;
  risk: ToolRiskLevel;
  description: string;
  category: string;
  timeoutMs: number;
  cancellable: boolean;
  requiresWorkspace: boolean;
  inputSchema: JsonSchema;
}

export type JsonSchemaType = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'null';

export interface JsonSchema {
  type?: JsonSchemaType | JsonSchemaType[];
  description?: string;
  required?: string[];
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

export interface ToolExecutionResult {
  record: ToolInvocationRecord;
  output: unknown;
}

export interface SuggestedToolCall {
  toolId: string;
  title: string;
  risk: ToolRiskLevel;
  input: Record<string, unknown>;
  reason: string;
}
