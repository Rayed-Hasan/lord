import { describe, it, expect } from 'vitest';
import {
  CommandHistory,
  suggestCommands,
  tokenize,
  parsePipeline,
} from '../src/terminal/index.js';
import {
  detectBuildSystem,
  planBuild,
  parseBuildOutput,
  summarizeBuild,
} from '../src/build/index.js';
import {
  remoteUri,
  parseRemoteUri,
  buildSshCommand,
  buildRsyncCommand,
  buildScpCommand,
  shellQuote,
  RemoteSession,
  type RemoteConnection,
} from '../src/remote/index.js';
import type { RemoteExecResult } from '../src/remote/index.js';

describe('terminal v2 (Phase 6.1)', () => {
  it('tracks history with dedup-aware frecency', () => {
    const history = new CommandHistory();
    history.add('git status', '/repo', { exitCode: 0, durationMs: 30 });
    history.add('pnpm test', '/repo', { exitCode: 0, durationMs: 900 });
    history.add('git status', '/repo', { exitCode: 0, durationMs: 28 });

    expect(history.size).toBe(3);
    expect(history.freq('git status')).toBe(2);
    // git status is more frequent AND most recent → ranks first
    expect(history.search('gi')[0]!.command).toBe('git status');
    expect(history.search('').length).toBeGreaterThan(0);
  });

  it('ranks prefix matches above substring matches', () => {
    const history = new CommandHistory();
    history.add('pnpm build', '/repo');
    history.add('pnpm run build:all', '/repo');
    const results = history.search('build');
    expect(results[0]!.command).toBe('pnpm build');
  });

  it('suggests from history first, then built-ins', () => {
    const history = new CommandHistory();
    history.add('docker ps -a', '/repo');
    const suggestions = suggestCommands('docker', history);
    expect(suggestions[0]!.source).toBe('history');
    expect(suggestions[0]!.command).toBe('docker ps -a');
    expect(suggestions.some((s) => s.command === 'docker ps' && s.source === 'builtin')).toBe(true);
  });

  it('tokenizes with quotes and escapes', () => {
    expect(tokenize(`git commit -m "fix: the 'bug'"`)).toEqual(['git', 'commit', '-m', "fix: the 'bug'"]);
    expect(tokenize("echo 'a b' c")).toEqual(['echo', 'a b', 'c']);
    expect(tokenize('ls  "my file.txt"')).toEqual(['ls', 'my file.txt']);
  });

  it('splits pipelines including && and ||', () => {
    expect(parsePipeline('cat a | grep x')).toEqual(['cat a', 'grep x']);
    expect(parsePipeline('pnpm build && pnpm test')).toEqual(['pnpm build', 'pnpm test']);
    expect(parsePipeline('falsy || fallback; third')).toEqual(['falsy', 'fallback', 'third']);
    expect(parsePipeline(`echo "a|b"`)).toEqual([`echo "a|b"`]);
  });
});

describe('build system (Phase 6.7)', () => {
  it('detects the build tool from marker files by priority', () => {
    const pnpm = detectBuildSystem(['package.json', 'pnpm-lock.yaml', 'tsconfig.json']);
    expect(pnpm!.id).toBe('pnpm');
    const cargo = detectBuildSystem(['src/main.rs', 'Cargo.toml']);
    expect(cargo!.language).toBe('rust');
    const csproj = detectBuildSystem(['src/App.cs', 'App.svc.csproj']);
    expect(csproj!.id).toBe('dotnet');
    expect(detectBuildSystem(['readme.md'])).toBeNull();
  });

  it('plans ordered tasks with release variants', () => {
    const profile = detectBuildSystem(['Cargo.toml'])!;
    const tasks = planBuild(profile, ['build', 'test'], { release: true });
    expect(tasks.map((t) => t.command)).toEqual(['cargo build --release', 'cargo test']);
  });

  it('skips task kinds the profile does not define', () => {
    const profile = detectBuildSystem(['requirements.txt'])!;
    const tasks = planBuild(profile, ['build', 'test', 'clean', 'debug']);
    // pip profile defines build + test only — clean/debug are skipped
    expect(tasks.map((t) => t.kind)).toEqual(['build', 'test']);
  });

  it('parses tsc output into diagnostics', () => {
    const output = [
      'src/app.ts(12,5): error TS2345: Argument of type x',
      'src/lib.ts(3,1): warning TS6133: unused var',
    ].join('\n');
    const summary = summarizeBuild(output);
    expect(summary.errors).toBe(1);
    expect(summary.warnings).toBe(1);
    expect(summary.diagnostics[0]).toMatchObject({ file: 'src/app.ts', line: 12, code: 'TS2345' });
    expect(summary.success).toBe(false);
  });

  it('parses rust and eslint output, links rust locations', () => {
    const output = [
      'error[E0308]: mismatched types',
      ' --> src/main.rs:14:9',
      '  14:5  error  Unexpected token    eslint(rule)',
    ].join('\n');
    const summary = summarizeBuild(output);
    expect(summary.errors).toBe(2);
    const rust = summary.diagnostics[0]!;
    expect(rust).toMatchObject({ code: 'E0308', file: 'src/main.rs', line: 14, column: 9 });
    expect(summarizeBuild('', 0).success).toBe(true);
    expect(summarizeBuild('', 1).success).toBe(false);
  });
});

function makeConnection(overrides: Partial<RemoteConnection> = {}): RemoteConnection {
  return {
    id: 'r1',
    name: 'staging',
    host: 'staging.example.com',
    port: 22,
    user: 'deploy',
    auth: { kind: 'agent' },
    remotePath: '/srv/app',
    ...overrides,
  };
}

function okExecutor(stdout = 'lord-remote-ok\npath-ok'): (cmd: string) => Promise<RemoteExecResult> {
  return async (cmd) => ({ command: cmd, exitCode: 0, stdout, stderr: '', durationMs: 42 });
}

describe('ssh/remote workspace (Phase 6.9)', () => {
  it('builds and parses lord-remote URIs', () => {
    const conn = makeConnection();
    const uri = remoteUri(conn, 'src/app.ts');
    expect(uri.scheme).toBe('lord-remote');
    expect(uri.path).toBe('deploy@staging.example.com:22/srv/app/src/app.ts');
    const parsed = parseRemoteUri(uri);
    expect(parsed).toEqual({ user: 'deploy', host: 'staging.example.com', port: 22, remotePath: '/srv/app/src/app.ts' });
  });

  it('builds ssh command vectors with key auth, jump host and forwards', () => {
    const conn = makeConnection({
      port: 2222,
      auth: { kind: 'key', keyPath: '~/.ssh/id_ed25519' },
      jumpHost: { host: 'bastion.example.com', user: 'jump', port: 2200 },
    });
    const args = buildSshCommand(conn, { command: 'tail -f log', forwardPorts: [5432] });
    expect(args.slice(0, 3)).toEqual(['ssh', '-p', '2222']);
    expect(args).toContain('-i');
    expect(args).toContain('~/.ssh/id_ed25519');
    expect(args).toContain('-J');
    expect(args).toContain('jump@bastion.example.com:2200');
    expect(args).toContain('-L');
    expect(args).toContain('5432:localhost:5432');
    expect(args[args.length - 2]).toBe('deploy@staging.example.com');
    expect(args[args.length - 1]).toBe('tail -f log');
  });

  it('builds rsync and scp command vectors', () => {
    const conn = makeConnection({ port: 2200, auth: { kind: 'key', keyPath: '/keys/k' } });
    const rsync = buildRsyncCommand(conn, './dist/', '/srv/app', { delete: true, exclude: ['node_modules'], dryRun: true });
    expect(rsync).toContain('--delete');
    expect(rsync).toContain('--dry-run');
    expect(rsync).toContain('--exclude');
    expect(rsync[rsync.length - 1]).toBe('deploy@staging.example.com:/srv/app');

    const scp = buildScpCommand(conn, './a.ts', '/srv/app/a.ts');
    expect(scp[0]).toBe('scp');
    expect(scp).toContain('-P');
    expect(scp).toContain('2200');
  });

  it('shell-quotes dangerous paths', () => {
    expect(shellQuote("/tmp/it's here")).toBe(`'/tmp/it'\\''s here'`);
  });

  it('connects, reports latency, and performs file ops', async () => {
    const calls: string[] = [];
    const conn = makeConnection();
    const session = new RemoteSession(conn, {
      exec: async (cmd, timeoutMs) => {
        calls.push(cmd);
        void timeoutMs;
        return okExecutor()(cmd);
      },
    });
    const states: string[] = [];
    session.subscribe((s) => states.push(s.state));

    await session.connect();
    expect(session.state).toBe('connected');
    expect(session.latencyMs).toBe(42);
    expect(states[0]).toBe('connecting');

    const content = await session.readFile('src/app.ts');
    expect(calls.at(-1)).toContain(`cat '/srv/app/src/app.ts'`);
    expect(content).toContain('lord-remote-ok');

    await session.writeFile('/abs/path.txt', 'hello');
    expect(calls.at(-1)).toContain(`cat > '/abs/path.txt'`);
    expect(calls.at(-1)).toContain("<<'LORD_EOF'");

    const files = await session.listDir('.');
    expect(files).toContain('lord-remote-ok');
  });

  it('transitions to error on unreachable hosts and failed probes', async () => {
    const conn = makeConnection();
    const failing = new RemoteSession(conn, {
      exec: async (cmd) => ({ command: cmd, exitCode: 255, stdout: '', stderr: 'Connection refused', durationMs: 5 }),
    });
    await failing.connect();
    expect(failing.state).toBe('error');
    expect(failing.lastError).toContain('Connection refused');

    const missingPath = new RemoteSession(conn, {
      exec: async (cmd) => ({ command: cmd, exitCode: 0, stdout: 'lord-remote-ok\n', stderr: '', durationMs: 5 }),
    });
    await missingPath.connect();
    expect(missingPath.state).toBe('error');
    expect(missingPath.lastError).toContain('Remote path not found');

    failing.disconnect();
    expect(failing.state).toBe('disconnected');
  });
});
