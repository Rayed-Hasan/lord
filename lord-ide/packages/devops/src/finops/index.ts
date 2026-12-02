// LORD IDE — FinOps / Infracost Integration (@lord/devops)
// Estimate monthly cloud cost and cost diffs on Terraform / OpenTofu plans.

import type { CommandExecutor } from '../terraform/index.js';

export interface InfracostProjectSummary {
  name: string;
  monthlyCost: string;
  diffMonthlyCost: string;
}

export interface InfracostSummary {
  currency: string;
  totalMonthlyCost: string;
  diffTotalMonthlyCost: string;
  projects: InfracostProjectSummary[];
}

/** Parse `infracost breakdown/diff --format json` output. */
export function parseInfracostJson(jsonText: string): InfracostSummary {
  const parsed = JSON.parse(jsonText) as {
    currency?: string;
    totalMonthlyCost?: string;
    diffTotalMonthlyCost?: string;
    projects?: Array<{
      name?: string;
      breakdown?: { totalMonthlyCost?: string };
      diff?: { totalMonthlyCost?: string };
    }>;
  };
  return {
    currency: parsed.currency ?? 'USD',
    totalMonthlyCost: parsed.totalMonthlyCost ?? '0',
    diffTotalMonthlyCost: parsed.diffTotalMonthlyCost ?? '0',
    projects: (parsed.projects ?? []).map((p) => ({
      name: p.name ?? 'default',
      monthlyCost: p.breakdown?.totalMonthlyCost ?? '0',
      diffMonthlyCost: p.diff?.totalMonthlyCost ?? '0',
    })),
  };
}

/** Infracost FinOps service backed by an injected CommandExecutor. */
export class FinOpsService {
  constructor(private readonly executor: CommandExecutor) {}

  public async breakdown(cwd: string, path = '.'): Promise<InfracostSummary> {
    const res = await this.executor.exec(
      'infracost',
      ['breakdown', '--path', path, '--format', 'json'],
      { cwd },
    );
    if (res.exitCode !== 0) throw new Error(res.stderr || `infracost breakdown failed (${res.exitCode})`);
    return parseInfracostJson(res.stdout);
  }

  public async diff(cwd: string, path = '.', compareTo?: string): Promise<InfracostSummary> {
    const args = ['diff', '--path', path, '--format', 'json'];
    if (compareTo) args.push('--compare-to', compareTo);
    const res = await this.executor.exec('infracost', args, { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `infracost diff failed (${res.exitCode})`);
    return parseInfracostJson(res.stdout);
  }
}
