// LORD IDE — Native Kubernetes (kubectl) & Helm Integration (@lord/devops)

import type { ShellCommandResult } from '@lord/core';
import type { CommandExecutor } from '../terraform/index.js';

export interface KubePodSummary {
  name: string;
  namespace: string;
  phase: string;
  ready: boolean;
  restarts: number;
  nodeName: string;
}

export interface HelmReleaseSummary {
  name: string;
  namespace: string;
  revision: string;
  status: string;
  chart: string;
  appVersion: string;
}

/** Parse `kubectl get pods -o json` output into concise pod summaries. */
export function parseKubePodsJson(jsonText: string): KubePodSummary[] {
  const parsed = JSON.parse(jsonText) as { items?: Array<Record<string, unknown>> };
  return (parsed.items ?? []).map((item) => {
    const meta = (item['metadata'] ?? {}) as Record<string, unknown>;
    const spec = (item['spec'] ?? {}) as Record<string, unknown>;
    const status = (item['status'] ?? {}) as Record<string, unknown>;
    const containers = (status['containerStatuses'] ?? []) as Array<Record<string, unknown>>;
    const ready = containers.length > 0 && containers.every((c) => Boolean(c['ready']));
    const restarts = containers.reduce((sum, c) => sum + Number(c['restartCount'] ?? 0), 0);
    return {
      name: String(meta['name'] ?? ''),
      namespace: String(meta['namespace'] ?? 'default'),
      phase: String(status['phase'] ?? 'Unknown'),
      ready,
      restarts,
      nodeName: String(spec['nodeName'] ?? ''),
    };
  });
}

/** Native kubectl wrapper backed by an injected CommandExecutor. */
export class KubernetesService {
  constructor(private readonly executor: CommandExecutor) {}

  public async getNamespaces(cwd: string): Promise<string[]> {
    const res = await this.executor.exec('kubectl', ['get', 'namespaces', '-o', 'jsonpath={.items[*].metadata.name}'], { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `kubectl get namespaces failed (${res.exitCode})`);
    return res.stdout.trim().split(/\s+/).filter(Boolean);
  }

  public async getPods(cwd: string, namespace?: string): Promise<KubePodSummary[]> {
    const args = ['get', 'pods', '-o', 'json'];
    if (namespace) args.push('-n', namespace);
    else args.push('--all-namespaces');
    const res = await this.executor.exec('kubectl', args, { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `kubectl get pods failed (${res.exitCode})`);
    return parseKubePodsJson(res.stdout);
  }

  public async getPodLogs(
    cwd: string,
    pod: string,
    options: { namespace?: string; container?: string; tail?: number; previous?: boolean } = {},
  ): Promise<ShellCommandResult> {
    const args = ['logs', pod, `--tail=${options.tail ?? 200}`];
    if (options.namespace) args.push('-n', options.namespace);
    if (options.container) args.push('-c', options.container);
    if (options.previous) args.push('--previous');
    return this.executor.exec('kubectl', args, { cwd });
  }

  public async execInPod(
    cwd: string,
    pod: string,
    command: string[],
    options: { namespace?: string; container?: string } = {},
  ): Promise<ShellCommandResult> {
    const args = ['exec', pod];
    if (options.namespace) args.push('-n', options.namespace);
    if (options.container) args.push('-c', options.container);
    args.push('--', ...command);
    return this.executor.exec('kubectl', args, { cwd });
  }

  /** Build a `kubectl port-forward` command descriptor for long-running daemon/terminal execution. */
  public static portForwardArgs(
    resource: string,
    localPort: number,
    remotePort: number,
    namespace?: string,
  ): { command: 'kubectl'; args: string[] } {
    const args = ['port-forward', resource, `${localPort}:${remotePort}`];
    if (namespace) args.push('-n', namespace);
    return { command: 'kubectl', args };
  }

  public async applyManifest(cwd: string, fileOrDir: string, namespace?: string): Promise<ShellCommandResult> {
    const args = ['apply', '-f', fileOrDir];
    if (namespace) args.push('-n', namespace);
    return this.executor.exec('kubectl', args, { cwd });
  }
}

/** Native Helm v3 wrapper backed by an injected CommandExecutor. */
export class HelmService {
  constructor(private readonly executor: CommandExecutor) {}

  public async listReleases(cwd: string, namespace?: string): Promise<HelmReleaseSummary[]> {
    const args = ['list', '-o', 'json'];
    if (namespace) args.push('-n', namespace);
    else args.push('--all-namespaces');
    const res = await this.executor.exec('helm', args, { cwd });
    if (res.exitCode !== 0) throw new Error(res.stderr || `helm list failed (${res.exitCode})`);
    const raw = JSON.parse(res.stdout) as Array<Record<string, unknown>>;
    return raw.map((r) => ({
      name: String(r['name'] ?? ''),
      namespace: String(r['namespace'] ?? ''),
      revision: String(r['revision'] ?? ''),
      status: String(r['status'] ?? ''),
      chart: String(r['chart'] ?? ''),
      appVersion: String(r['app_version'] ?? ''),
    }));
  }

  public async template(
    cwd: string,
    release: string,
    chart: string,
    options: { namespace?: string; valuesFiles?: string[]; set?: Record<string, string> } = {},
  ): Promise<ShellCommandResult> {
    const args = ['template', release, chart];
    if (options.namespace) args.push('-n', options.namespace);
    for (const vf of options.valuesFiles ?? []) args.push('-f', vf);
    for (const [k, v] of Object.entries(options.set ?? {})) args.push('--set', `${k}=${v}`);
    return this.executor.exec('helm', args, { cwd });
  }

  public async lint(cwd: string, chart: string, valuesFiles: string[] = []): Promise<ShellCommandResult> {
    const args = ['lint', chart];
    for (const vf of valuesFiles) args.push('-f', vf);
    return this.executor.exec('helm', args, { cwd });
  }

  public async upgrade(
    cwd: string,
    release: string,
    chart: string,
    options: {
      namespace?: string;
      install?: boolean;
      createNamespace?: boolean;
      valuesFiles?: string[];
      set?: Record<string, string>;
      atomic?: boolean;
      dryRun?: boolean;
    } = {},
  ): Promise<ShellCommandResult> {
    const args = ['upgrade', release, chart];
    if (options.install !== false) args.push('--install');
    if (options.createNamespace) args.push('--create-namespace');
    if (options.namespace) args.push('-n', options.namespace);
    if (options.atomic) args.push('--atomic');
    if (options.dryRun) args.push('--dry-run');
    for (const vf of options.valuesFiles ?? []) args.push('-f', vf);
    for (const [k, v] of Object.entries(options.set ?? {})) args.push('--set', `${k}=${v}`);
    return this.executor.exec('helm', args, { cwd });
  }

  public async rollback(
    cwd: string,
    release: string,
    revision = 0,
    namespace?: string,
  ): Promise<ShellCommandResult> {
    const args = ['rollback', release, String(revision)];
    if (namespace) args.push('-n', namespace);
    return this.executor.exec('helm', args, { cwd });
  }
}
