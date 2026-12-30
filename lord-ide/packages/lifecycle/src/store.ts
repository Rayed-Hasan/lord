// LORD IDE — Persistent lifecycle run store (@lord/lifecycle)
// Runs live under <workspace>/.lord/lifecycle/<run-id>/run.json with command
// logs and structured evidence beside it. Writes are atomic (tmp + rename).

import { createHash, randomUUID } from 'crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'fs/promises';
import { basename, join, resolve } from 'path';
import { resolvePathInsideRoot, type ShellCommandResult } from '@lord/core';
import { redactSecrets } from './policy.js';
import type { ArtifactRef, LifecycleRun, LifecycleRunSummary } from './types.js';

const RUN_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const MAX_ARTIFACT_BYTES = 5 * 1024 * 1024;

export function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function safeArtifactName(name: string): string {
  const cleaned = basename(name).replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 120);
  return cleaned || `artifact-${randomUUID()}`;
}

export class LifecycleRunStore {
  public readonly workspaceRoot: string;
  public readonly rootDir: string;

  constructor(workspaceRoot: string) {
    this.workspaceRoot = resolve(workspaceRoot);
    this.rootDir = resolvePathInsideRoot(this.workspaceRoot, '.lord/lifecycle');
  }

  public runDir(runId: string): string {
    if (!RUN_ID_PATTERN.test(runId)) throw new Error(`Invalid lifecycle run id: ${runId}`);
    return resolvePathInsideRoot(this.workspaceRoot, `.lord/lifecycle/${runId}`);
  }

  public artifactDir(runId: string): string {
    return join(this.runDir(runId), 'artifacts');
  }

  public async ensure(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true });
  }

  public async save(run: LifecycleRun): Promise<void> {
    await this.ensure();
    const dir = this.runDir(run.id);
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'run.json');
    const tmp = join(dir, `.run.${process.pid}.${Date.now()}.tmp`);
    await writeFile(tmp, `${JSON.stringify(run, null, 2)}\n`, 'utf8');
    await rename(tmp, file);
  }

  public async load(runId: string): Promise<LifecycleRun | null> {
    try {
      const text = await readFile(join(this.runDir(runId), 'run.json'), 'utf8');
      return JSON.parse(text) as LifecycleRun;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  public async list(limit = 100): Promise<LifecycleRunSummary[]> {
    await this.ensure();
    const entries = await readdir(this.rootDir, { withFileTypes: true }).catch(() => []);
    const summaries: LifecycleRunSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !RUN_ID_PATTERN.test(entry.name)) continue;
      const run = await this.load(entry.name).catch(() => null);
      if (!run) continue;
      summaries.push(toSummary(run));
      if (summaries.length >= limit) break;
    }
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public async writeArtifact(
    runId: string,
    name: string,
    content: string,
    kind: ArtifactRef['kind'] = 'log',
    mediaType = 'text/plain; charset=utf-8',
  ): Promise<ArtifactRef> {
    content = redactSecrets(content);
    if (Buffer.byteLength(content, 'utf8') > MAX_ARTIFACT_BYTES) {
      content = `${content.slice(0, MAX_ARTIFACT_BYTES)}\n[LORD] artifact truncated at ${MAX_ARTIFACT_BYTES} bytes`;
    }
    const dir = this.artifactDir(runId);
    await mkdir(dir, { recursive: true });
    const safeName = safeArtifactName(name);
    const file = join(dir, safeName);
    await writeFile(file, content, 'utf8');
    const info = await stat(file);
    return {
      id: `${runId}:${safeName}`,
      name: safeName,
      kind,
      path: `.lord/lifecycle/${runId}/artifacts/${safeName}`,
      mediaType,
      sizeBytes: info.size,
      sha256: sha256Text(content),
      createdAt: Date.now(),
    };
  }

  public async writeCommandLog(runId: string, recordId: string, result: ShellCommandResult & { id?: string }): Promise<ArtifactRef> {
    const text = [
      `$ ${result.command}`,
      '',
      '--- stdout ---',
      result.stdout,
      '',
      '--- stderr ---',
      result.stderr,
      '',
      `exit=${result.exitCode} durationMs=${result.durationMs}`,
    ].join('\n');
    return this.writeArtifact(runId, `${recordId}.log`, text, 'log');
  }
}

export function toSummary(run: LifecycleRun): LifecycleRunSummary {
  return {
    id: run.id,
    title: run.title,
    goal: run.goal,
    runType: run.runType ?? 'generic',
    status: run.status,
    workspaceRoot: run.workspaceRoot,
    actor: run.actor,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    checkCount: run.checks.length,
    failedChecks: run.checks.filter((c) => c.resultStatus === 'failed').length,
    pendingApprovals: run.approvals.filter((a) => a.decision === 'pending').length,
    actionCount: run.actions.length,
    proofCount: run.proof.length,
  };
}
