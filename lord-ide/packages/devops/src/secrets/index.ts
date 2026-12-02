// LORD IDE — Secrets Management: HashiCorp Vault & SOPS (@lord/devops)
// Decrypt/edit SOPS files and read/write HashiCorp Vault secrets without plaintext .env files.

import type { ShellCommandResult } from '@lord/core';
import type { CommandExecutor } from '../terraform/index.js';

/** HashiCorp Vault CLI service backed by an injected CommandExecutor. */
export class VaultService {
  constructor(private readonly executor: CommandExecutor) {}

  public async status(cwd: string): Promise<Record<string, unknown>> {
    const res = await this.executor.exec('vault', ['status', '-format=json'], { cwd });
    if (!res.stdout.trim()) throw new Error(res.stderr || `vault status failed (${res.exitCode})`);
    return JSON.parse(res.stdout) as Record<string, unknown>;
  }

  public async readSecret(cwd: string, path: string): Promise<Record<string, unknown>> {
    const res = await this.executor.exec('vault', ['kv', 'get', '-format=json', path], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `vault kv get failed (${res.exitCode})`);
    const parsed = JSON.parse(res.stdout) as { data?: { data?: Record<string, unknown> } };
    return parsed.data?.data ?? {};
  }

  public async writeSecret(
    cwd: string,
    path: string,
    entries: Record<string, string>,
  ): Promise<ShellCommandResult> {
    const pairs = Object.entries(entries).map(([k, v]) => `${k}=${v}`);
    return this.executor.exec('vault', ['kv', 'put', path, ...pairs], { cwd });
  }

  public async listSecrets(cwd: string, path: string): Promise<string[]> {
    const res = await this.executor.exec('vault', ['kv', 'list', '-format=json', path], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `vault kv list failed (${res.exitCode})`);
    return JSON.parse(res.stdout) as string[];
  }
}

/** Mozilla/CNCF SOPS service backed by an injected CommandExecutor. */
export class SopsService {
  constructor(private readonly executor: CommandExecutor) {}

  public async decrypt(cwd: string, filePath: string): Promise<string> {
    const res = await this.executor.exec('sops', ['--decrypt', filePath], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `sops --decrypt failed (${res.exitCode})`);
    return res.stdout;
  }

  public async encrypt(cwd: string, filePath: string, inPlace = false): Promise<ShellCommandResult> {
    const args = ['--encrypt'];
    if (inPlace) args.push('-i');
    args.push(filePath);
    return this.executor.exec('sops', args, { cwd });
  }

  /** Run a command with decrypted SOPS secrets injected only into that process's env. */
  public async execWithSecrets(
    cwd: string,
    secretsFile: string,
    command: string[],
  ): Promise<ShellCommandResult> {
    return this.executor.exec('sops', ['exec-env', secretsFile, command.join(' ')], { cwd });
  }
}
