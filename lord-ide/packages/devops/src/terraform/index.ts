// LORD IDE — Terraform Integration (@lord/devops)
// Native CLI wrapper + output parsers for Terraform IaC workflows.

import type { ShellCommandResult } from '@lord/core';
import type { DockerExecutor } from '../docker/index.js';

export type CommandExecutor = DockerExecutor;

export interface TerraformPlanSummary {
  hasChanges: boolean;
  toAdd: number;
  toChange: number;
  toDestroy: number;
  rawOutput: string;
}

export interface TerraformValidationResult {
  valid: boolean;
  errorCount: number;
  warningCount: number;
  diagnostics: Array<{ severity: string; summary: string; detail?: string }>;
}

export interface TerraformOutputValue {
  sensitive: boolean;
  type: unknown;
  value: unknown;
}

/** Parse `terraform plan` text output for resource change counts. */
export function parseTerraformPlan(output: string): TerraformPlanSummary {
  if (/No changes\.\s+Your infrastructure matches the configuration/i.test(output)) {
    return { hasChanges: false, toAdd: 0, toChange: 0, toDestroy: 0, rawOutput: output };
  }
  const match = /Plan:\s*(\d+)\s+to add,\s*(\d+)\s+to change,\s*(\d+)\s+to destroy/i.exec(output);
  if (match) {
    const toAdd = Number(match[1]);
    const toChange = Number(match[2]);
    const toDestroy = Number(match[3]);
    return {
      hasChanges: toAdd + toChange + toDestroy > 0,
      toAdd,
      toChange,
      toDestroy,
      rawOutput: output,
    };
  }
  return { hasChanges: false, toAdd: 0, toChange: 0, toDestroy: 0, rawOutput: output };
}

/** Parse `terraform validate -json` output. */
export function parseTerraformValidateJson(jsonText: string): TerraformValidationResult {
  const parsed = JSON.parse(jsonText) as {
    valid?: boolean;
    error_count?: number;
    warning_count?: number;
    diagnostics?: Array<{ severity?: string; summary?: string; detail?: string }>;
  };
  return {
    valid: Boolean(parsed.valid),
    errorCount: parsed.error_count ?? 0,
    warningCount: parsed.warning_count ?? 0,
    diagnostics: (parsed.diagnostics ?? []).map((d) => ({
      severity: d.severity ?? 'error',
      summary: d.summary ?? '',
      ...(d.detail !== undefined ? { detail: d.detail } : {}),
    })),
  };
}

/** Parse `terraform state list` output into resource addresses. */
export function parseTerraformStateList(output: string): string[] {
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** Parse `terraform output -json` output. */
export function parseTerraformOutputs(jsonText: string): Record<string, TerraformOutputValue> {
  return JSON.parse(jsonText) as Record<string, TerraformOutputValue>;
}

/** Terraform / OpenTofu service backed by an injected CommandExecutor. */
export class TerraformService {
  private readonly bin: 'terraform' | 'tofu';

  constructor(
    private readonly executor: CommandExecutor,
    binary: 'terraform' | 'tofu' = 'terraform',
  ) {
    this.bin = binary;
  }

  public async init(cwd: string, options: { upgrade?: boolean; backendConfig?: string[] } = {}): Promise<ShellCommandResult> {
    const args = ['init', '-input=false', '-no-color'];
    if (options.upgrade) args.push('-upgrade');
    for (const cfg of options.backendConfig ?? []) args.push(`-backend-config=${cfg}`);
    return this.executor.exec(this.bin, args, { cwd });
  }

  public async validate(cwd: string): Promise<TerraformValidationResult> {
    const res = await this.executor.exec(this.bin, ['validate', '-json'], { cwd });
    if (res.stdout.trim()) return parseTerraformValidateJson(res.stdout);
    throw new Error(res.stderr || `${this.bin} validate failed (${res.exitCode})`);
  }

  public async plan(
    cwd: string,
    options: { varFile?: string; vars?: Record<string, string>; out?: string; destroy?: boolean } = {},
  ): Promise<TerraformPlanSummary> {
    const args = ['plan', '-input=false', '-no-color'];
    if (options.destroy) args.push('-destroy');
    if (options.varFile) args.push(`-var-file=${options.varFile}`);
    for (const [k, v] of Object.entries(options.vars ?? {})) args.push('-var', `${k}=${v}`);
    if (options.out) args.push(`-out=${options.out}`);
    const res = await this.executor.exec(this.bin, args, { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout || `${this.bin} plan failed (${res.exitCode})`);
    return parseTerraformPlan(res.stdout);
  }

  /** Detect live infrastructure drift via `plan -detailed-exitcode` (0 = clean, 2 = drifted). */
  public async detectDrift(
    cwd: string,
    options: { varFile?: string; vars?: Record<string, string> } = {},
  ): Promise<{ drifted: boolean; summary: TerraformPlanSummary }> {
    const args = ['plan', '-input=false', '-no-color', '-detailed-exitcode'];
    if (options.varFile) args.push(`-var-file=${options.varFile}`);
    for (const [k, v] of Object.entries(options.vars ?? {})) args.push('-var', `${k}=${v}`);
    const res = await this.executor.exec(this.bin, args, { cwd });
    if (res.exitCode === 1) throw new Error(res.stderr || res.stdout || `${this.bin} drift check failed`);
    return {
      drifted: res.exitCode === 2,
      summary: parseTerraformPlan(res.stdout),
    };
  }

  public async apply(
    cwd: string,
    options: { planFile?: string; varFile?: string; vars?: Record<string, string>; autoApprove?: boolean } = {},
  ): Promise<ShellCommandResult> {
    const args = ['apply', '-input=false', '-no-color'];
    if (options.autoApprove !== false) args.push('-auto-approve');
    if (options.varFile) args.push(`-var-file=${options.varFile}`);
    for (const [k, v] of Object.entries(options.vars ?? {})) args.push('-var', `${k}=${v}`);
    if (options.planFile) args.push(options.planFile);
    return this.executor.exec(this.bin, args, { cwd });
  }

  public async destroy(cwd: string, options: { varFile?: string; vars?: Record<string, string>; autoApprove?: boolean } = {}): Promise<ShellCommandResult> {
    const args = ['destroy', '-input=false', '-no-color'];
    if (options.autoApprove !== false) args.push('-auto-approve');
    if (options.varFile) args.push(`-var-file=${options.varFile}`);
    for (const [k, v] of Object.entries(options.vars ?? {})) args.push('-var', `${k}=${v}`);
    return this.executor.exec(this.bin, args, { cwd });
  }

  public async stateList(cwd: string): Promise<string[]> {
    const res = await this.executor.exec(this.bin, ['state', 'list'], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `${this.bin} state list failed (${res.exitCode})`);
    return parseTerraformStateList(res.stdout);
  }

  public async outputs(cwd: string): Promise<Record<string, TerraformOutputValue>> {
    const res = await this.executor.exec(this.bin, ['output', '-json'], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `${this.bin} output failed (${res.exitCode})`);
    return parseTerraformOutputs(res.stdout);
  }

  public async workspaceList(cwd: string): Promise<{ current: string; workspaces: string[] }> {
    const res = await this.executor.exec(this.bin, ['workspace', 'list'], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `${this.bin} workspace list failed (${res.exitCode})`);
    let current = 'default';
    const workspaces: string[] = [];
    for (const raw of res.stdout.split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('*')) {
        const name = line.replace(/^\*\s*/, '').trim();
        current = name;
        workspaces.push(name);
      } else {
        workspaces.push(line);
      }
    }
    return { current, workspaces };
  }
}
