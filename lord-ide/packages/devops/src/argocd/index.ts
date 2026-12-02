// LORD IDE — ArgoCD Integration (@lord/devops)
// Native ArgoCD REST API + CLI service for GitOps application management.

import type { ShellCommandResult } from '@lord/core';
import type { CommandExecutor } from '../terraform/index.js';

export interface ArgoApplicationSummary {
  name: string;
  namespace: string;
  project: string;
  syncStatus: 'Synced' | 'OutOfSync' | 'Unknown' | string;
  healthStatus: 'Healthy' | 'Progressing' | 'Degraded' | 'Suspended' | 'Missing' | 'Unknown' | string;
  repoUrl: string;
  path: string;
  targetRevision: string;
}

export interface ArgoCDClientOptions {
  serverUrl: string;
  authToken?: string;
  fetchImpl?: typeof fetch;
}

/** Parse ArgoCD Application JSON object into a concise summary. */
export function parseArgoApplication(raw: Record<string, unknown>): ArgoApplicationSummary {
  const metadata = (raw['metadata'] ?? {}) as Record<string, unknown>;
  const spec = (raw['spec'] ?? {}) as Record<string, unknown>;
  const source = (spec['source'] ?? {}) as Record<string, unknown>;
  const status = (raw['status'] ?? {}) as Record<string, unknown>;
  const sync = (status['sync'] ?? {}) as Record<string, unknown>;
  const health = (status['health'] ?? {}) as Record<string, unknown>;

  return {
    name: String(metadata['name'] ?? ''),
    namespace: String(metadata['namespace'] ?? 'argocd'),
    project: String(spec['project'] ?? 'default'),
    syncStatus: String(sync['status'] ?? 'Unknown'),
    healthStatus: String(health['status'] ?? 'Unknown'),
    repoUrl: String(source['repoURL'] ?? ''),
    path: String(source['path'] ?? ''),
    targetRevision: String(source['targetRevision'] ?? 'HEAD'),
  };
}

/** ArgoCD REST API v1 client. */
export class ArgoCDClient {
  public readonly serverUrl: string;
  private readonly authToken: string | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ArgoCDClientOptions) {
    this.serverUrl = options.serverUrl.replace(/\/+$/, '');
    this.authToken = options.authToken;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (this.authToken) headers['Authorization'] = `Bearer ${this.authToken}`;
    const res = await this.fetchImpl(`${this.serverUrl}${path}`, { ...init, headers });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`ArgoCD ${init?.method ?? 'GET'} ${path} failed (${res.status}): ${body}`);
    }
    return (await res.json()) as T;
  }

  public async listApplications(): Promise<ArgoApplicationSummary[]> {
    const data = await this.request<{ items?: Array<Record<string, unknown>> }>('/api/v1/applications');
    return (data.items ?? []).map(parseArgoApplication);
  }

  public async getApplication(name: string): Promise<ArgoApplicationSummary> {
    const data = await this.request<Record<string, unknown>>(`/api/v1/applications/${encodeURIComponent(name)}`);
    return parseArgoApplication(data);
  }

  public async syncApplication(
    name: string,
    options: { revision?: string; prune?: boolean; dryRun?: boolean } = {},
  ): Promise<ArgoApplicationSummary> {
    const data = await this.request<Record<string, unknown>>(
      `/api/v1/applications/${encodeURIComponent(name)}/sync`,
      {
        method: 'POST',
        body: JSON.stringify({
          revision: options.revision,
          prune: options.prune ?? false,
          dryRun: options.dryRun ?? false,
        }),
      },
    );
    return parseArgoApplication(data);
  }

  public async rollbackApplication(name: string, id: number): Promise<ArgoApplicationSummary> {
    const data = await this.request<Record<string, unknown>>(
      `/api/v1/applications/${encodeURIComponent(name)}/rollback`,
      {
        method: 'POST',
        body: JSON.stringify({ id }),
      },
    );
    return parseArgoApplication(data);
  }
}

/** ArgoCD CLI wrapper backed by an injected CommandExecutor. */
export class ArgoCDCliService {
  constructor(private readonly executor: CommandExecutor) {}

  public async listApps(cwd: string): Promise<ArgoApplicationSummary[]> {
    const res = await this.executor.exec('argocd', ['app', 'list', '-o', 'json'], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `argocd app list failed (${res.exitCode})`);
    const items = JSON.parse(res.stdout) as Array<Record<string, unknown>>;
    return items.map(parseArgoApplication);
  }

  public async syncApp(cwd: string, name: string, prune = false): Promise<ShellCommandResult> {
    const args = ['app', 'sync', name];
    if (prune) args.push('--prune');
    return this.executor.exec('argocd', args, { cwd });
  }

  public async diffApp(cwd: string, name: string): Promise<ShellCommandResult> {
    return this.executor.exec('argocd', ['app', 'diff', name], { cwd });
  }
}
