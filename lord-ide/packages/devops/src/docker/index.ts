// LORD IDE — Docker Integration (Phase 6.5)
// Build, run, inspect, and manage containers from the IDE. The service is
// command-composing + output-parsing logic; the host shell injects the
// actual executor so every path is testable without Docker installed.
// IntelliJ Docker integration + Leon-agent workflows inspired.

import type { ShellCommandResult } from '@lord/core';

/** The transport the host provides (spawns real docker CLI calls). */
export interface DockerExecutor {
  exec(command: string, args: string[], options?: { cwd?: string }): Promise<ShellCommandResult>;
}

export interface ContainerInfo {
  id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  ports: string;
  createdAt: string;
}

export interface ImageInfo {
  id: string;
  repository: string;
  tag: string;
  size: string;
  createdAt: string;
}

export interface RunContainerOptions {
  name?: string;
  /** Port mappings in docker syntax, e.g. ['8080:80']. */
  ports?: string[];
  env?: Record<string, string>;
  volumes?: Array<{ host: string; container: string; readOnly?: boolean }>;
  detach?: boolean;
  remove?: boolean;
  network?: string;
  /** Command to run inside the container. */
  command?: string[];
}

/** Parse `docker ps --format '{{json .}}'` output (one JSON object per line). */
export function parseDockerPs(jsonLines: string): ContainerInfo[] {
  return jsonLines
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const obj = JSON.parse(line) as Record<string, string>;
      return {
        id: obj['ID'] ?? '',
        name: obj['Names'] ?? '',
        image: obj['Image'] ?? '',
        status: obj['Status'] ?? '',
        state: obj['State'] ?? '',
        ports: obj['Ports'] ?? '',
        createdAt: obj['CreatedAt'] ?? '',
      };
    });
}

/** Parse `docker images --format '{{json .}}'` output. */
export function parseDockerImages(jsonLines: string): ImageInfo[] {
  return jsonLines
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const obj = JSON.parse(line) as Record<string, string>;
      return {
        id: obj['ID'] ?? '',
        repository: obj['Repository'] ?? '',
        tag: obj['Tag'] ?? '',
        size: obj['Size'] ?? '',
        createdAt: obj['CreatedAt'] ?? '',
      };
    });
}

export class DockerService {
  constructor(private readonly executor: DockerExecutor) {}

  /** True when the docker CLI is installed and the daemon reachable. */
  public async available(): Promise<boolean> {
    const result = await this.executor.exec('docker', ['version', '--format', '{{.Server.Version}}']);
    return result.exitCode === 0;
  }

  public async listContainers(all = false): Promise<ContainerInfo[]> {
    const args = ['ps', '--format', '{{json .}}'];
    if (all) args.push('-a');
    const result = await this.executor.exec('docker', args);
    if (result.exitCode !== 0) {
      throw new Error(result.stderr.trim() || 'docker ps failed');
    }
    return parseDockerPs(result.stdout);
  }

  public async listImages(): Promise<ImageInfo[]> {
    const result = await this.executor.exec('docker', ['images', '--format', '{{json .}}']);
    if (result.exitCode !== 0) {
      throw new Error(result.stderr.trim() || 'docker images failed');
    }
    return parseDockerImages(result.stdout);
  }

  public async build(
    tag: string,
    context: string,
    options: { dockerfile?: string; buildArgs?: Record<string, string>; target?: string } = {},
  ): Promise<ShellCommandResult> {
    const args = ['build', '-t', tag];
    if (options.dockerfile) args.push('-f', options.dockerfile);
    if (options.target) args.push('--target', options.target);
    for (const [key, value] of Object.entries(options.buildArgs ?? {})) {
      args.push('--build-arg', `${key}=${value}`);
    }
    args.push(context);
    return this.executor.exec('docker', args);
  }

  public async run(image: string, options: RunContainerOptions = {}): Promise<ShellCommandResult> {
    const args = ['run'];
    if (options.detach !== false) args.push('-d');
    if (options.remove) args.push('--rm');
    if (options.name) args.push('--name', options.name);
    for (const port of options.ports ?? []) args.push('-p', port);
    for (const [key, value] of Object.entries(options.env ?? {})) args.push('-e', `${key}=${value}`);
    for (const volume of options.volumes ?? []) {
      args.push('-v', `${volume.host}:${volume.container}${volume.readOnly ? ':ro' : ''}`);
    }
    if (options.network) args.push('--network', options.network);
    args.push(image);
    for (const part of options.command ?? []) args.push(part);
    return this.executor.exec('docker', args);
  }

  public stop(container: string): Promise<ShellCommandResult> {
    return this.executor.exec('docker', ['stop', container]);
  }

  public remove(container: string, force = false): Promise<ShellCommandResult> {
    const args = ['rm'];
    if (force) args.push('-f');
    args.push(container);
    return this.executor.exec('docker', args);
  }

  public logs(container: string, tail = 100, follow = false): Promise<ShellCommandResult> {
    const args = ['logs', '--tail', String(tail)];
    if (follow) args.push('-f');
    args.push(container);
    return this.executor.exec('docker', args);
  }
}
