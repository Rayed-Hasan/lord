// LORD IDE — SSH/Remote Workspace (Phase 6.9)
// Connection model + `lord-remote://` URI scheme for remote workspaces:
// edit files on a server as if local. Pure logic — the desktop shell mediates
// the actual SSH transport through the injected executor.
// Zed remote/remote_connection/remote_server inspired.

import type { LordUri } from '../model/index.js';

export type RemoteAuth =
  | { kind: 'agent' }
  | { kind: 'key'; keyPath: string }
  | { kind: 'password-env'; envVar: string };

export interface RemoteConnection {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  auth: RemoteAuth;
  /** Absolute workspace root on the remote machine. */
  remotePath: string;
  jumpHost?: { host: string; user?: string; port?: number };
}

export type RemoteSessionState =
  | 'disconnected'
  | 'connecting'
  | 'authenticating'
  | 'connected'
  | 'reconnecting'
  | 'error';

/** Build the canonical `lord-remote://user@host:port/abs/path` URI. */
export function remoteUri(conn: Pick<RemoteConnection, 'host' | 'port' | 'user' | 'remotePath'>, filePath?: string): LordUri {
  const base = `${conn.user}@${conn.host}:${conn.port}${joinRemote(conn.remotePath, filePath ?? '')}`;
  return { scheme: 'lord-remote', path: base };
}

/** Split a `lord-remote://` URI back into connection coordinates + remote path. */
export function parseRemoteUri(uri: LordUri): {
  user: string;
  host: string;
  port: number;
  remotePath: string;
} {
  const match = /^([^@]+)@([^:]+):(\d+)(\/.*)$/.exec(uri.path);
  if (!match) {
    throw new Error(`Invalid lord-remote URI: ${uri.scheme}://${uri.path}`);
  }
  return { user: match[1]!, host: match[2]!, port: parseInt(match[3]!, 10), remotePath: match[4]! };
}

function joinRemote(root: string, filePath: string): string {
  if (!filePath) return root;
  const clean = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  return `${root.replace(/\/+$/, '')}/${clean}`;
}

/** POSIX shell single-quote a value. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** ssh argument vector for running `command` (or a bare shell) on the host. */
export function buildSshCommand(
  conn: RemoteConnection,
  options: { command?: string; forwardPorts?: number[]; extra?: string[] } = {},
): string[] {
  const args = ['ssh', '-p', String(conn.port), '-o', 'BatchMode=yes'];
  if (conn.auth.kind === 'key') args.push('-i', conn.auth.keyPath);
  if (conn.jumpHost) {
    const j = conn.jumpHost;
    const jump = `${j.user ? `${j.user}@` : ''}${j.host}${j.port ? `:${j.port}` : ''}`;
    args.push('-J', jump);
  }
  for (const port of options.forwardPorts ?? []) {
    args.push('-L', `${port}:localhost:${port}`);
  }
  for (const extra of options.extra ?? []) args.push(extra);
  args.push(`${conn.user}@${conn.host}`);
  if (options.command !== undefined) args.push(options.command);
  return args;
}

/** rsync argument vector for syncing a local folder to the remote workspace. */
export function buildRsyncCommand(
  conn: RemoteConnection,
  localPath: string,
  remotePath: string,
  options: { delete?: boolean; exclude?: string[]; dryRun?: boolean } = {},
): string[] {
  const args = ['rsync', '-az', '--info=progress2'];
  if (options.delete) args.push('--delete');
  if (options.dryRun) args.push('--dry-run');
  for (const pattern of options.exclude ?? []) args.push('--exclude', pattern);
  if (conn.port !== 22) args.push('-e', `ssh -p ${conn.port}`);
  if (conn.auth.kind === 'key') args.push('-e', `ssh -p ${conn.port} -i ${conn.auth.keyPath}`);
  args.push(localPath, `${conn.user}@${conn.host}:${remotePath}`);
  return args;
}

/** scp argument vector for a single file transfer. */
export function buildScpCommand(conn: RemoteConnection, localPath: string, remotePath: string): string[] {
  const args = ['scp', '-P', String(conn.port)];
  if (conn.auth.kind === 'key') args.push('-i', conn.auth.keyPath);
  args.push(localPath, `${conn.user}@${conn.host}:${remotePath}`);
  return args;
}

/** Result shape shared with the rest of LORD (matches ShellCommandResult). */
export interface RemoteExecResult {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

/** The transport the host shell provides (ssh runner). */
export interface RemoteExecutor {
  exec(command: string, timeoutMs?: number): Promise<RemoteExecResult>;
}

export interface RemoteSessionOptions {
  /** Keep-alive probe interval for the state machine (informational). */
  keepAliveMs?: number;
}

/**
 * Remote workspace session: state machine + file operations mediated by the
 * injected executor. The editor binds read/write/stat to this; latency is
 * tracked for the status bar.
 */
export class RemoteSession {
  public state: RemoteSessionState = 'disconnected';
  public lastError: string | undefined;
  public latencyMs = 0;
  private readonly listeners = new Set<(session: RemoteSession) => void>();

  constructor(
    public readonly connection: RemoteConnection,
    private readonly executor: RemoteExecutor,
    private readonly options: RemoteSessionOptions = {},
  ) {}

  public subscribe(listener: (session: RemoteSession) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(state: RemoteSessionState): void {
    this.state = state;
    for (const l of this.listeners) l(this);
  }

  /** Open the workspace: probe the host, then verify the remote path exists. */
  public async connect(): Promise<void> {
    this.lastError = undefined;
    this.setState('connecting');
    this.setState('authenticating');
    const probe = await this.executor.exec('echo lord-remote-ok && test -d ' + shellQuote(this.connection.remotePath) + ' && echo path-ok', 10_000);
    this.latencyMs = probe.durationMs;
    if (probe.exitCode !== 0) {
      this.lastError = probe.stderr.trim() || `ssh exited with ${probe.exitCode}`;
      this.setState('error');
      return;
    }
    if (!probe.stdout.includes('lord-remote-ok')) {
      this.lastError = 'Authentication failed (no response from host)';
      this.setState('error');
      return;
    }
    if (!probe.stdout.includes('path-ok')) {
      this.lastError = `Remote path not found: ${this.connection.remotePath}`;
      this.setState('error');
      return;
    }
    this.setState('connected');
  }

  public disconnect(): void {
    this.setState('disconnected');
  }

  /** Read a remote file via `cat`. */
  public async readFile(remoteFilePath: string): Promise<string> {
    const abs = this.abs(remoteFilePath);
    const result = await this.executor.exec(`cat ${shellQuote(abs)}`);
    if (result.exitCode !== 0) {
      throw new Error(result.stderr.trim() || `readFile failed: ${abs}`);
    }
    return result.stdout;
  }

  /** Write a remote file via a heredoc (content-safe, no interpolation). */
  public async writeFile(remoteFilePath: string, content: string): Promise<void> {
    const abs = this.abs(remoteFilePath);
    const result = await this.executor.exec(
      `cat > ${shellQuote(abs)} <<'LORD_EOF'\n${content}\nLORD_EOF`,
    );
    if (result.exitCode !== 0) {
      throw new Error(result.stderr.trim() || `writeFile failed: ${abs}`);
    }
  }

  /** Directory listing via `ls -1`. */
  public async listDir(remoteDirPath: string): Promise<string[]> {
    const abs = this.abs(remoteDirPath);
    const result = await this.executor.exec(`ls -1 ${shellQuote(abs)}`);
    if (result.exitCode !== 0) {
      throw new Error(result.stderr.trim() || `listDir failed: ${abs}`);
    }
    return result.stdout.split('\n').filter((line) => line.length > 0);
  }

  private abs(p: string): string {
    return p.startsWith('/') ? p : joinRemote(this.connection.remotePath, p);
  }
}
