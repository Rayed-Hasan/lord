// LORD IDE — Typed tool catalog with risk tiers (@lord/lifecycle)
// Contracts are the agent/developer-facing surface: every call has a schema,
// timeout/cancellation policy, structured argv (never a raw shell string), and
// an explicit read / local-write / remote-mutate risk class.

import type { JsonSchema, LifecycleCheck, ToolDescriptor, ToolRiskLevel } from './types.js';

export interface ToolContract extends ToolDescriptor {
  checkKind?: LifecycleCheck['kind'];
  rollbackHint?: string;
}

const str = (description: string, extra: Partial<JsonSchema> = {}): JsonSchema => ({
  type: 'string',
  description,
  ...extra,
});
const num = (description: string, extra: Partial<JsonSchema> = {}): JsonSchema => ({
  type: 'number',
  description,
  ...extra,
});
const bool = (description: string): JsonSchema => ({ type: 'boolean', description });
const strArray = (description: string): JsonSchema => ({
  type: 'array',
  description,
  items: { type: 'string' },
});
const stringMap = (description: string): JsonSchema => ({
  type: 'object',
  description,
  additionalProperties: { type: 'string' } as JsonSchema,
});
const cwdSchema = str('Workspace-relative or absolute directory inside the workspace root.');
const envSchema = stringMap('Extra environment variables for the command.');

function contract(partial: Omit<ToolContract, 'cancellable' | 'requiresWorkspace'> & Partial<Pick<ToolContract, 'cancellable' | 'requiresWorkspace'>>): ToolContract {
  return {
    cancellable: true,
    requiresWorkspace: true,
    ...partial,
  };
}

const COMMAND_INPUT: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['command'],
  properties: {
    command: str('Executable name or workspace-relative path. Do not include shell syntax.', {
      minLength: 1,
      maxLength: 256,
      pattern: '^[^\\s|&;<>`$(){}\\[\\]]+$',
    }),
    args: strArray('Structured argv elements. Prefer this over shell strings.'),
    cwd: cwdSchema,
    env: envSchema,
    timeoutMs: num('Execution timeout in milliseconds.', { minimum: 100, maximum: 600_000 }),
  },
};

export const TOOL_CATALOG: ToolContract[] = [
  // ─── Workspace reads / local writes ────────────────────────────────────────
  contract({
    id: 'workspace.read_file',
    title: 'Read workspace file',
    risk: 'read' satisfies ToolRiskLevel,
    category: 'workspace',
    description: 'Read a UTF-8 file inside the workspace root with a size cap.',
    timeoutMs: 10_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['path'],
      properties: {
        path: str('Workspace-relative file path.', { minLength: 1, maxLength: 1024 }),
        maxChars: num('Maximum characters to return.', { minimum: 100, maximum: 200_000 }),
      },
    },
  }),
  contract({
    id: 'workspace.list_dir',
    title: 'List workspace directory',
    risk: 'read',
    category: 'workspace',
    description: 'List files and folders inside the workspace root.',
    timeoutMs: 10_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { path: str('Workspace-relative directory path.') },
    },
  }),
  contract({
    id: 'workspace.search',
    title: 'Search workspace text',
    risk: 'read',
    category: 'workspace',
    description: 'Search workspace files for literal text using the Rust index when available.',
    timeoutMs: 20_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['query'],
      properties: {
        query: str('Literal search query.', { minLength: 1, maxLength: 512 }),
        limit: num('Maximum matches.', { minimum: 1, maximum: 200 }),
      },
    },
  }),
  contract({
    id: 'workspace.apply_edit',
    title: 'Apply workspace edit',
    risk: 'local-write',
    category: 'workspace',
    checkKind: 'other',
    description: 'Write complete proposed content to a workspace file after review.',
    timeoutMs: 10_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['path', 'content'],
      properties: {
        path: str('Workspace-relative file path.', { minLength: 1, maxLength: 1024 }),
        content: str('Complete replacement file content.', { maxLength: 1_000_000 }),
      },
    },
    rollbackHint: 'Restore the previous file content recorded in the run change evidence.',
  }),

  // ─── Git evidence ──────────────────────────────────────────────────────────
  contract({
    id: 'git.status',
    title: 'Git status',
    risk: 'read',
    category: 'git',
    description: 'Read branch, upstream, and porcelain change status for the workspace.',
    timeoutMs: 15_000,
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  }),
  contract({
    id: 'git.diff',
    title: 'Git diff',
    risk: 'read',
    category: 'git',
    description: 'Read a unified diff for the workspace, optionally scoped to one path.',
    timeoutMs: 20_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: str('Optional workspace-relative path to diff.'),
        staged: bool('Read staged changes instead of the working tree.'),
      },
    },
  }),

  // ─── Universal runner ──────────────────────────────────────────────────────
  contract({
    id: 'runner.exec',
    title: 'Run structured command',
    risk: 'local-write',
    category: 'runner',
    checkKind: 'build',
    description: 'Universal argv runner shared by tests, builds, plans, and deploy tasks. No shell string.',
    timeoutMs: 120_000,
    inputSchema: COMMAND_INPUT,
  }),

  // ─── Docker / Compose narrow stack ─────────────────────────────────────────
  contract({
    id: 'docker.build',
    title: 'Build container image',
    risk: 'local-write',
    category: 'docker',
    checkKind: 'build',
    description: 'Build a Docker image from a workspace context.',
    timeoutMs: 600_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['tag'],
      properties: {
        tag: str('Image tag, e.g. lord-api:dev.', { minLength: 1, maxLength: 256 }),
        context: cwdSchema,
        dockerfile: str('Dockerfile path relative to context.'),
        target: str('Optional build target.'),
        buildArgs: stringMap('Docker build arguments.'),
      },
    },
  }),
  contract({
    id: 'docker.compose_config',
    title: 'Validate Compose config',
    risk: 'read',
    category: 'docker',
    checkKind: 'plan',
    description: 'Render and validate a docker compose file without starting services.',
    timeoutMs: 30_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        file: str('Compose file path relative to workspace root.'),
        projectName: str('Compose project name.'),
      },
    },
  }),
  contract({
    id: 'docker.compose_up',
    title: 'Start Compose stack',
    risk: 'local-write',
    category: 'docker',
    description: 'Start the local Compose stack (staging-like local environment).',
    timeoutMs: 180_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        file: str('Compose file path relative to workspace root.'),
        projectName: str('Compose project name.'),
        services: strArray('Optional service names to start.'),
        detach: bool('Run detached (default true).'),
      },
    },
    rollbackHint: 'Run docker.compose_down for the same file/project.',
  }),
  contract({
    id: 'docker.compose_down',
    title: 'Stop Compose stack',
    risk: 'local-write',
    category: 'docker',
    description: 'Stop and remove the local Compose stack.',
    timeoutMs: 120_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        file: str('Compose file path relative to workspace root.'),
        projectName: str('Compose project name.'),
        services: strArray('Optional service names to stop.'),
        volumes: bool('Remove named volumes.'),
      },
    },
    rollbackHint: 'Restart with docker.compose_up for the same file/project.',
  }),
  contract({
    id: 'docker.ps',
    title: 'List Docker containers',
    risk: 'read',
    category: 'docker',
    description: 'List local Docker containers.',
    timeoutMs: 15_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { all: bool('Include stopped containers.') },
    },
  }),
  contract({
    id: 'docker.logs',
    title: 'Read Docker logs',
    risk: 'read',
    category: 'docker',
    description: 'Read recent logs for a Docker container.',
    timeoutMs: 20_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['container'],
      properties: {
        container: str('Container id or name.', { minLength: 1, maxLength: 256 }),
        tail: num('Number of log lines.', { minimum: 1, maximum: 5000 }),
      },
    },
  }),
  contract({
    id: 'docker.health',
    title: 'Inspect Docker health',
    risk: 'read',
    category: 'docker',
    description: 'Inspect the health state of a Docker container.',
    timeoutMs: 15_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['container'],
      properties: { container: str('Container id or name.', { minLength: 1, maxLength: 256 }) },
    },
  }),

  // ─── Security / supply-chain checks ────────────────────────────────────────
  contract({
    id: 'security.trivy_image',
    title: 'Trivy image scan',
    risk: 'read',
    category: 'security',
    checkKind: 'scan',
    description: 'Scan a container image with Trivy and return normalized findings.',
    timeoutMs: 300_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['image'],
      properties: {
        image: str('Image reference to scan.', { minLength: 1, maxLength: 512 }),
        severities: strArray('Severities to report, e.g. CRITICAL/HIGH.'),
      },
    },
  }),
  contract({
    id: 'security.trivy_fs',
    title: 'Trivy filesystem scan',
    risk: 'read',
    category: 'security',
    checkKind: 'scan',
    description: 'Scan the workspace filesystem with Trivy.',
    timeoutMs: 300_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { targetPath: str('Workspace-relative target path.') },
    },
  }),
  contract({
    id: 'security.trivy_config',
    title: 'Trivy IaC config scan',
    risk: 'read',
    category: 'security',
    checkKind: 'scan',
    description: 'Scan IaC/config files with Trivy misconfiguration checks.',
    timeoutMs: 300_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { targetPath: str('Workspace-relative target path.') },
    },
  }),
  contract({
    id: 'security.checkov',
    title: 'Checkov IaC scan',
    risk: 'read',
    category: 'security',
    checkKind: 'scan',
    description: 'Scan infrastructure-as-code with Checkov.',
    timeoutMs: 300_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { directory: str('Workspace-relative directory to scan.') },
    },
  }),
  contract({
    id: 'security.syft_sbom',
    title: 'Generate SBOM',
    risk: 'read',
    category: 'security',
    checkKind: 'sbom',
    description: 'Generate a CycloneDX or SPDX SBOM for a workspace target.',
    timeoutMs: 300_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['target'],
      properties: {
        target: str('SBOM target, e.g. dir:. or an image reference.', { minLength: 1, maxLength: 512 }),
        format: { type: 'string', enum: ['cyclonedx-json', 'spdx-json'], description: 'SBOM format.' },
      },
    },
  }),

  // ─── CI provider (GitHub Actions) ──────────────────────────────────────────
  contract({
    id: 'ci.github_actions.validate',
    title: 'Validate GitHub Actions workflows',
    risk: 'read',
    category: 'ci',
    checkKind: 'ci',
    description: 'Parse .github/workflows YAML and verify each workflow has jobs.',
    timeoutMs: 20_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { path: str('Optional workflow file or directory relative to workspace root.') },
    },
  }),

  // ─── Terraform / OpenTofu staging ──────────────────────────────────────────
  contract({
    id: 'terraform.init',
    title: 'Terraform init',
    risk: 'local-write',
    category: 'terraform',
    checkKind: 'build',
    description: 'Initialize a Terraform/OpenTofu working directory inside the workspace.',
    timeoutMs: 300_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['cwd'],
      properties: {
        cwd: cwdSchema,
        binary: { type: 'string', enum: ['terraform', 'tofu'], description: 'Terraform binary to use.' },
        upgrade: bool('Upgrade provider/module dependencies.'),
        backendConfig: strArray('Backend config arguments.'),
      },
    },
  }),
  contract({
    id: 'terraform.validate',
    title: 'Terraform validate',
    risk: 'read',
    category: 'terraform',
    checkKind: 'plan',
    description: 'Validate Terraform configuration and return diagnostics.',
    timeoutMs: 120_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['cwd'],
      properties: {
        cwd: cwdSchema,
        binary: { type: 'string', enum: ['terraform', 'tofu'], description: 'Terraform binary to use.' },
      },
    },
  }),
  contract({
    id: 'terraform.plan',
    title: 'Terraform plan',
    risk: 'read',
    category: 'terraform',
    checkKind: 'plan',
    description: 'Produce an infrastructure plan for review before any mutation.',
    timeoutMs: 300_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['cwd'],
      properties: {
        cwd: cwdSchema,
        binary: { type: 'string', enum: ['terraform', 'tofu'], description: 'Terraform binary to use.' },
        varFile: str('Variable file relative to cwd.'),
        vars: stringMap('Terraform variables.'),
        out: str('Optional plan output file relative to cwd.'),
        destroy: bool('Plan a destroy operation.'),
      },
    },
  }),
  contract({
    id: 'terraform.apply',
    title: 'Terraform apply',
    risk: 'remote-mutate',
    category: 'terraform',
    description: 'Apply a Terraform/OpenTofu plan to the target environment after approval.',
    timeoutMs: 600_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['cwd'],
      properties: {
        cwd: cwdSchema,
        binary: { type: 'string', enum: ['terraform', 'tofu'], description: 'Terraform binary to use.' },
        planFile: str('Saved plan file to apply.'),
        varFile: str('Variable file relative to cwd.'),
        vars: stringMap('Terraform variables.'),
        autoApprove: bool('Pass -auto-approve to Terraform after LORD approval.'),
      },
    },
    rollbackHint: 'Run terraform.destroy or apply the previous saved plan.',
  }),
  contract({
    id: 'terraform.destroy',
    title: 'Terraform destroy',
    risk: 'remote-mutate',
    category: 'terraform',
    description: 'Destroy Terraform/OpenTofu-managed infrastructure after approval.',
    timeoutMs: 600_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['cwd'],
      properties: {
        cwd: cwdSchema,
        binary: { type: 'string', enum: ['terraform', 'tofu'], description: 'Terraform binary to use.' },
        varFile: str('Variable file relative to cwd.'),
        vars: stringMap('Terraform variables.'),
        autoApprove: bool('Pass -auto-approve to Terraform after LORD approval.'),
      },
    },
    rollbackHint: 'Re-apply the last known-good plan or state backup.',
  }),
  contract({
    id: 'terraform.outputs',
    title: 'Terraform outputs',
    risk: 'read',
    category: 'terraform',
    description: 'Read Terraform outputs for deployment identity and health targets.',
    timeoutMs: 60_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['cwd'],
      properties: {
        cwd: cwdSchema,
        binary: { type: 'string', enum: ['terraform', 'tofu'], description: 'Terraform binary to use.' },
      },
    },
  }),

  // ─── Kubernetes / Helm remote mutations ────────────────────────────────────
  contract({
    id: 'kubernetes.get_namespaces',
    title: 'List Kubernetes namespaces',
    risk: 'read',
    category: 'kubernetes',
    description: 'List namespaces from the configured kube context.',
    timeoutMs: 30_000,
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  }),
  contract({
    id: 'kubernetes.get_pods',
    title: 'List Kubernetes pods',
    risk: 'read',
    category: 'kubernetes',
    description: 'List pods in a namespace from the configured kube context.',
    timeoutMs: 30_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { namespace: str('Kubernetes namespace.') },
    },
  }),
  contract({
    id: 'kubernetes.get_pod_logs',
    title: 'Read Kubernetes pod logs',
    risk: 'read',
    category: 'kubernetes',
    description: 'Read logs from a Kubernetes pod.',
    timeoutMs: 30_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['pod'],
      properties: {
        pod: str('Pod name.', { minLength: 1, maxLength: 256 }),
        namespace: str('Kubernetes namespace.'),
        container: str('Container name.'),
        tail: num('Number of log lines.', { minimum: 1, maximum: 5000 }),
        previous: bool('Read previous container logs.'),
      },
    },
  }),
  contract({
    id: 'kubernetes.apply_manifest',
    title: 'Apply Kubernetes manifest',
    risk: 'remote-mutate',
    category: 'kubernetes',
    description: 'Apply a Kubernetes manifest inside the workspace after approval.',
    timeoutMs: 120_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['file'],
      properties: {
        file: str('Manifest path relative to workspace root.', { minLength: 1, maxLength: 1024 }),
        namespace: str('Target namespace.'),
      },
    },
    rollbackHint: 'Run kubectl rollout undo or apply the previous manifest revision.',
  }),
  contract({
    id: 'helm.template',
    title: 'Render Helm template',
    risk: 'read',
    category: 'helm',
    checkKind: 'plan',
    description: 'Render Helm chart templates without touching a cluster.',
    timeoutMs: 60_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['release', 'chart'],
      properties: {
        release: str('Helm release name.', { minLength: 1, maxLength: 128 }),
        chart: str('Chart path or reference.', { minLength: 1, maxLength: 512 }),
        namespace: str('Target namespace.'),
        valuesFiles: strArray('Values files relative to workspace root.'),
        set: stringMap('Helm --set values.'),
      },
    },
  }),
  contract({
    id: 'helm.upgrade',
    title: 'Helm upgrade',
    risk: 'remote-mutate',
    category: 'helm',
    description: 'Upgrade a Helm release after explicit approval.',
    timeoutMs: 180_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['release', 'chart'],
      properties: {
        release: str('Helm release name.', { minLength: 1, maxLength: 128 }),
        chart: str('Chart path or reference.', { minLength: 1, maxLength: 512 }),
        namespace: str('Target namespace.'),
        valuesFiles: strArray('Values files relative to workspace root.'),
        set: stringMap('Helm --set values.'),
        version: str('Chart version.'),
      },
    },
    rollbackHint: 'Run helm.rollback with the previous revision.',
  }),
  contract({
    id: 'helm.rollback',
    title: 'Helm rollback',
    risk: 'remote-mutate',
    category: 'helm',
    description: 'Roll back a Helm release after explicit approval.',
    timeoutMs: 120_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['release'],
      properties: {
        release: str('Helm release name.', { minLength: 1, maxLength: 128 }),
        revision: num('Revision to roll back to.', { minimum: 0 }),
        namespace: str('Target namespace.'),
      },
    },
    rollbackHint: 'Re-upgrade to the last known-good chart version.',
  }),

  // ─── Observability proof signals ───────────────────────────────────────────
  contract({
    id: 'observability.prometheus_health',
    title: 'Prometheus health',
    risk: 'read',
    category: 'observability',
    description: 'Check Prometheus /-/healthy and /-/ready endpoints.',
    timeoutMs: 15_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        baseUrl: str('Prometheus base URL.', { maxLength: 512 }),
        bearerToken: str('Optional bearer token.'),
      },
    },
    requiresWorkspace: false,
  }),
  contract({
    id: 'observability.prometheus_query',
    title: 'PromQL query',
    risk: 'read',
    category: 'observability',
    description: 'Run an instant PromQL query against Prometheus.',
    timeoutMs: 30_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['query'],
      properties: {
        baseUrl: str('Prometheus base URL.', { maxLength: 512 }),
        bearerToken: str('Optional bearer token.'),
        query: str('PromQL expression.', { minLength: 1, maxLength: 4096 }),
        time: str('Optional RFC3339 or Unix evaluation time.'),
      },
    },
    requiresWorkspace: false,
  }),
  contract({
    id: 'observability.prometheus_targets',
    title: 'Prometheus targets',
    risk: 'read',
    category: 'observability',
    description: 'List Prometheus scrape targets and health.',
    timeoutMs: 30_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        baseUrl: str('Prometheus base URL.', { maxLength: 512 }),
        bearerToken: str('Optional bearer token.'),
      },
    },
    requiresWorkspace: false,
  }),
  contract({
    id: 'observability.loki_labels',
    title: 'Loki labels',
    risk: 'read',
    category: 'observability',
    description: 'List Loki label names for LogQL evidence queries.',
    timeoutMs: 20_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        baseUrl: str('Loki base URL.', { maxLength: 512 }),
        bearerToken: str('Optional bearer token.'),
      },
    },
    requiresWorkspace: false,
  }),
  contract({
    id: 'observability.loki_query',
    title: 'LogQL query',
    risk: 'read',
    category: 'observability',
    description: 'Run a LogQL range query against Loki for post-deploy logs.',
    timeoutMs: 30_000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['logql'],
      properties: {
        baseUrl: str('Loki base URL.', { maxLength: 512 }),
        bearerToken: str('Optional bearer token.'),
        logql: str('LogQL expression.', { minLength: 1, maxLength: 4096 }),
        limit: num('Maximum log entries.', { minimum: 1, maximum: 1000 }),
        start: str('Optional RFC3339 or nanosecond start time.'),
        end: str('Optional RFC3339 or nanosecond end time.'),
      },
    },
    requiresWorkspace: false,
  }),
];

export function toolContract(toolId: string): ToolContract | undefined {
  return TOOL_CATALOG.find((tool) => tool.id === toolId);
}

export function listToolDescriptors(): ToolDescriptor[] {
  return TOOL_CATALOG.map((tool) => ({
    id: tool.id,
    title: tool.title,
    risk: tool.risk,
    description: tool.description,
    category: tool.category,
    timeoutMs: tool.timeoutMs,
    cancellable: tool.cancellable,
    requiresWorkspace: tool.requiresWorkspace,
    inputSchema: tool.inputSchema,
  }));
}
