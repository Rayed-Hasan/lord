// LORD IDE — Ansible Integration (@lord/devops)
// Native CLI wrapper + inventory/play-recap parsers for Ansible automation.

import type { ShellCommandResult } from '@lord/core';
import type { CommandExecutor } from '../terraform/index.js';

export interface AnsiblePlayRecapHost {
  host: string;
  ok: number;
  changed: number;
  unreachable: number;
  failed: number;
  skipped: number;
}

export interface AnsiblePlaybookOptions {
  inventory?: string;
  limit?: string;
  tags?: string[];
  extraVars?: Record<string, string>;
  check?: boolean;
  diff?: boolean;
  become?: boolean;
}

/** Parse Ansible `PLAY RECAP` lines into per-host counters. */
export function parseAnsiblePlayRecap(output: string): AnsiblePlayRecapHost[] {
  const results: AnsiblePlayRecapHost[] = [];
  const lines = output.split('\n');
  let inRecap = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (/^PLAY RECAP\s*\*+/i.test(line)) {
      inRecap = true;
      continue;
    }
    if (!inRecap || !line) continue;
    const match =
      /^(\S+)\s*:\s*ok=(\d+)\s+changed=(\d+)\s+unreachable=(\d+)\s+failed=(\d+)\s+skipped=(\d+)/i.exec(line);
    if (match) {
      results.push({
        host: match[1]!,
        ok: Number(match[2]),
        changed: Number(match[3]),
        unreachable: Number(match[4]),
        failed: Number(match[5]),
        skipped: Number(match[6]),
      });
    }
  }
  return results;
}

/** Parse `ansible-inventory --list` JSON output into group -> hosts map. */
export function parseAnsibleInventoryJson(jsonText: string): Record<string, string[]> {
  const parsed = JSON.parse(jsonText) as Record<string, { hosts?: string[] }>;
  const groups: Record<string, string[]> = {};
  for (const [group, data] of Object.entries(parsed)) {
    if (group === '_meta') continue;
    if (Array.isArray(data?.hosts)) {
      groups[group] = data.hosts;
    }
  }
  return groups;
}

/** Ansible service backed by an injected CommandExecutor. */
export class AnsibleService {
  constructor(private readonly executor: CommandExecutor) {}

  private buildPlaybookArgs(playbook: string, options: AnsiblePlaybookOptions = {}): string[] {
    const args: string[] = [playbook];
    if (options.inventory) args.push('-i', options.inventory);
    if (options.limit) args.push('--limit', options.limit);
    if (options.tags?.length) args.push('--tags', options.tags.join(','));
    if (options.extraVars && Object.keys(options.extraVars).length > 0) {
      args.push('--extra-vars', JSON.stringify(options.extraVars));
    }
    if (options.check) args.push('--check');
    if (options.diff) args.push('--diff');
    if (options.become) args.push('--become');
    return args;
  }

  public async runPlaybook(
    cwd: string,
    playbook: string,
    options: AnsiblePlaybookOptions = {},
  ): Promise<{ result: ShellCommandResult; recap: AnsiblePlayRecapHost[] }> {
    const result = await this.executor.exec('ansible-playbook', this.buildPlaybookArgs(playbook, options), { cwd });
    return { result, recap: parseAnsiblePlayRecap(result.stdout) };
  }

  public async syntaxCheck(cwd: string, playbook: string, inventory?: string): Promise<ShellCommandResult> {
    const args = [playbook, '--syntax-check'];
    if (inventory) args.push('-i', inventory);
    return this.executor.exec('ansible-playbook', args, { cwd });
  }

  public async listInventory(cwd: string, inventory?: string): Promise<Record<string, string[]>> {
    const args = ['--list'];
    if (inventory) args.push('-i', inventory);
    const res = await this.executor.exec('ansible-inventory', args, { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `ansible-inventory failed (${res.exitCode})`);
    return parseAnsibleInventoryJson(res.stdout);
  }

  public async ping(cwd: string, pattern = 'all', inventory?: string): Promise<ShellCommandResult> {
    const args = [pattern, '-m', 'ping'];
    if (inventory) args.push('-i', inventory);
    return this.executor.exec('ansible', args, { cwd });
  }

  public async galaxyInstall(cwd: string, roleOrRequirements: string, isRequirementsFile = false): Promise<ShellCommandResult> {
    const args = ['install'];
    if (isRequirementsFile) args.push('-r', roleOrRequirements);
    else args.push(roleOrRequirements);
    return this.executor.exec('ansible-galaxy', args, { cwd });
  }
}
