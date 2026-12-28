// LORD IDE — @lord/testing
// First-class testing infrastructure: Microsoft Playwright for web automation
// and Testcontainers (Node + .NET) for real-infrastructure integration tests.
// Phase 5 additions: self-healing selectors, autonomous browser agent,
// coverage overlay models, and AI test generation.

import { spawn } from 'child_process';
import { writeFile, mkdir, rm } from 'fs/promises';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import type { TestRunResult, TestFailure, ShellCommandResult } from '@lord/core';
import { lordBus, EVENTS } from '@lord/core';

// Phase 5 — Testing Fortress additions
export * from './healing/selectors.js';
export * from './healing/browser-agent.js';
export * from './coverage/index.js';
export * from './recorder/index.js';
export * from './dashboard/index.js';

// Phase 10.8 — Smoke Test Suite
export * from './smoke/index.js';

// Selenium WebDriver & Grid integration & .NET Testcontainers runner
export * from './selenium/index.js';
export { runDotnetContainerTest, generateDotnetTestClass } from './testcontainers/dotnet/index.js';

export interface PlaywrightTestOptions {
  browser?: 'chromium' | 'firefox' | 'webkit';
  headless?: boolean;
  workers?: number;
  baseURL?: string;
  trace?: 'on' | 'off' | 'retain-on-failure';
  screenshot?: 'on' | 'off' | 'only-on-failure';
  timeoutMs?: number;
}

export interface CommandRunnerOptions {
  cwd?: string;
  timeoutMs?: number;
  env?: Record<string, string>;
  onOutput?: (data: string) => void;
}

/** Run a command and capture stdout/stderr/exit code (shared by all runners) */
/**
 * Commands that are .cmd shims on Windows (npx, pnpm, etc.) must spawn through
 * the shell; real executables (node, git, docker, …) must not, or argument
 * quoting gets mangled. Detect the shim case instead of blanket-enabling shell.
 */
function needsShell(command: string): boolean {
  if (process.platform !== 'win32') return false;
  const bare = command.toLowerCase().replace(/\.(exe|cmd|bat)$/, '');
  return ['npx', 'pnpm', 'npm', 'yarn', 'bunx'].includes(bare);
}

export async function runCommand(
  command: string,
  args: string[],
  options: CommandRunnerOptions = {},
): Promise<ShellCommandResult> {
  const started = Date.now();
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      shell: needsShell(command),
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = options.timeoutMs
      ? setTimeout(() => {
          if (!settled) {
            settled = true;
            child.kill();
            resolvePromise({
              command: `${command} ${args.join(' ')}`,
              exitCode: 124,
              stdout,
              stderr: stderr + `\n[LORD] Timed out after ${options.timeoutMs}ms`,
              durationMs: Date.now() - started,
            });
          }
        }, options.timeoutMs)
      : null;

    child.stdout?.on('data', (d: Buffer) => {
      const text = d.toString();
      stdout += text;
      options.onOutput?.(text);
    });
    child.stderr?.on('data', (d: Buffer) => {
      const text = d.toString();
      stderr += text;
      options.onOutput?.(text);
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolvePromise({
        command: `${command} ${args.join(' ')}`,
        exitCode: 127,
        stdout,
        stderr: stderr + `\n${err.message}`,
        durationMs: Date.now() - started,
      });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolvePromise({
        command: `${command} ${args.join(' ')}`,
        exitCode: code ?? 1,
        stdout,
        stderr,
        durationMs: Date.now() - started,
      });
    });
  });
}

// ─── Playwright Runner ────────────────────────────────────────────────────────

export class PlaywrightRunner {
  /**
   * Run Playwright tests. Uses the project's installed @playwright/test when
   * present (cwd must contain playwright.config.ts or package.json), otherwise
   * runs an inline ad-hoc spec from a temp directory.
   */
  public async runTest(
    testFilePath: string,
    options: PlaywrightTestOptions = {},
  ): Promise<TestRunResult> {
    const startedAt = Date.now();
    void lordBus.emit(EVENTS.TEST_RUN_START, { framework: 'playwright', testFilePath });

    const args = ['playwright', 'test', resolve(testFilePath), '--reporter=json'];
    if (options.browser) args.push(`--project=${options.browser}`);
    if (options.headless !== false) args.push('--headed=false');
    if (options.workers) args.push(`--workers=${options.workers}`);
    if (options.trace) args.push(`--trace=${options.trace}`);
    if (options.screenshot) args.push(`--screenshot=${options.screenshot}`);

    const runOptions: CommandRunnerOptions = { timeoutMs: options.timeoutMs ?? 300_000 };
    if (options.baseURL) runOptions.cwd = process.cwd();
    const result = await runCommand('npx', args, runOptions);

    const parsed = parsePlaywrightJson(result.stdout);
    const failures: TestFailure[] = (parsed?.suites ?? [])
      .flatMap((s) => s.specs ?? [])
      .filter((spec) => spec.ok === false)
      .map((spec) => ({
        testName: spec.title,
        message: spec.tests?.[0]?.results?.[0]?.error?.message ?? 'Test failed',
      }));

    const run: TestRunResult = {
      framework: 'playwright',
      passed: parsed?.stats?.expected ?? (result.exitCode === 0 ? 1 : 0),
      failed: parsed?.stats?.unexpected ?? (result.exitCode === 0 ? 0 : 1),
      skipped: parsed?.stats?.skipped ?? 0,
      duration: Date.now() - startedAt,
      failures,
    };

    void lordBus.emit(EVENTS.TEST_RUN_END, { framework: 'playwright', result });
    return run;
  }

  /** Generate a Playwright spec from a natural-language goal + URL */
  public generateTestScript(userGoal: string, url: string): string {
    return `import { test, expect } from '@playwright/test';

// LORD Playwright automation: ${userGoal}
test.describe('${userGoal.replace(/'/g, "\\'")}', () => {
  test('execute automated flow', async ({ page }) => {
    await page.goto('${url}');
    await expect(page).toHaveTitle(/.+/);
    await page.screenshot({ path: 'artifacts/playwright-step.png' });
  });
});
`;
  }

  /** Generate a complete playwright.config.ts for a workspace */
  public generateConfig(baseURL = 'http://localhost:3000'): string {
    return `import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL: '${baseURL}',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
`;
  }

  /** One-shot: write a spec, run it with npx playwright, clean up */
  public async runAdHoc(
    userGoal: string,
    url: string,
    options: PlaywrightTestOptions = {},
  ): Promise<TestRunResult & { output: string }> {
    const dir = join(tmpdir(), `lord-pw-${Date.now()}`);
    await mkdir(dir, { recursive: true });
    const specPath = join(dir, 'adhoc.spec.ts');
    await writeFile(specPath, this.generateTestScript(userGoal, url), 'utf-8');
    try {
      const result = await this.runTest(specPath, options);
      const output = `LORD Playwright ad-hoc run: ${result.passed} passed, ${result.failed} failed`;
      return { ...result, output };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

interface PlaywrightJsonReport {
  stats?: { expected?: number; unexpected?: number; skipped?: number; flaky?: number };
  suites?: Array<{
    title?: string;
    specs?: Array<{
      title: string;
      ok?: boolean;
      tests?: Array<{ results?: Array<{ error?: { message?: string } }> }>;
    }>;
  }>;
}

export function parsePlaywrightJson(stdout: string): PlaywrightJsonReport | null {
  const start = stdout.indexOf('{');
  if (start < 0) return null;
  // Extract the first balanced JSON object (report may be embedded in log noise)
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < stdout.length; i++) {
    const ch = stdout[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(stdout.slice(start, i + 1)) as PlaywrightJsonReport;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

// ─── Testcontainers Runner ────────────────────────────────────────────────────

export type ContainerService = 'postgres' | 'mysql' | 'mongodb' | 'redis' | 'rabbitmq' | 'kafka' | 'mariadb';

export interface ContainerConfig {
  image: string;
  ports?: Record<string, string>;
  environment?: Record<string, string>;
  reuse?: boolean;
}

export class TestcontainersRunner {
  /**
   * Run a Node.js Testcontainers-based test file with vitest.
   * Requires Docker on the host; fails gracefully with a clear message when
   * Docker is unavailable.
   */
  public async runNodeContainerTest(
    testFilePath: string,
    options: { cwd?: string; timeoutMs?: number; onOutput?: (data: string) => void } = {},
  ): Promise<TestRunResult> {
    const startedAt = Date.now();
    void lordBus.emit(EVENTS.TEST_RUN_START, { framework: 'testcontainers', testFilePath });

    const dockerCheck = await runCommand('docker', ['info', '--format', 'ok'], { timeoutMs: 10_000 });
    if (dockerCheck.exitCode !== 0 || !dockerCheck.stdout.includes('ok')) {
      const run: TestRunResult = {
        framework: 'testcontainers',
        passed: 0,
        failed: 1,
        skipped: 0,
        duration: Date.now() - startedAt,
        failures: [{
          testName: 'docker availability',
          message: 'Docker is not running. Start Docker Desktop (or the dockerd service) to run Testcontainers tests.',
        }],
      };
      void lordBus.emit(EVENTS.TEST_RUN_END, { framework: 'testcontainers', result: run });
      return run;
    }

    const containerOptions: CommandRunnerOptions = { timeoutMs: options.timeoutMs ?? 600_000 };
    if (options.cwd) containerOptions.cwd = options.cwd;
    if (options.onOutput) containerOptions.onOutput = options.onOutput;
    const result = await runCommand('npx', ['vitest', 'run', resolve(testFilePath)], containerOptions);

    const passed = /(\d+) passed/.exec(result.stdout);
    const failed = /(\d+) failed/.exec(result.stdout);
    const run: TestRunResult = {
      framework: 'testcontainers',
      passed: passed ? parseInt(passed[1]!, 10) : result.exitCode === 0 ? 1 : 0,
      failed: failed ? parseInt(failed[1]!, 10) : result.exitCode === 0 ? 0 : 1,
      skipped: 0,
      duration: Date.now() - startedAt,
      failures: failed
        ? [{ testName: 'container test', message: result.stderr.slice(-2000) || 'See output for details' }]
        : [],
    };

    void lordBus.emit(EVENTS.TEST_RUN_END, { framework: 'testcontainers', result: run });
    return run;
  }

  /** Generate a Node.js Testcontainers test for a service */
  public generateNodeContainerTest(service: ContainerService): string {
    switch (service) {
      case 'postgres':
        return `import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';

describe('PostgreSQL Container Test', () => {
  let container: any;
  let client: Client;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start();
    client = new Client({ connectionString: container.getConnectionUri() });
    await client.connect();
  }, 120_000);

  afterAll(async () => {
    await client.end();
    await container.stop();
  });

  test('executes database query in real isolated container', async () => {
    const res = await client.query('SELECT NOW()');
    expect(res.rows).toBeDefined();
  });
});
`;
      case 'redis':
        return `import { GenericContainer } from 'testcontainers';
import Redis from 'ioredis';

describe('Redis Container Test', () => {
  let container: any;
  let redis: Redis;

  beforeAll(async () => {
    container = await new GenericContainer('redis:7-alpine').withExposedPorts(6379).start();
    redis = new Redis({
      host: container.getHost(),
      port: container.getMappedPort(6379),
    });
  }, 120_000);

  afterAll(async () => {
    await redis.quit();
    await container.stop();
  });

  test('sets and gets cache keys in isolated container', async () => {
    await redis.set('lord:status', 'active');
    const val = await redis.get('lord:status');
    expect(val).toBe('active');
  });
});
`;
      case 'mongodb':
        return `import { MongoClient } from 'mongodb';

describe('MongoDB Container Test', () => {
  let client: MongoClient;

  beforeAll(async () => {
    // Started via testcontainers in beforeAll hook of your harness
  });

  test('inserts and reads documents', async () => {
    // See @testcontainers/mongodb for container lifecycle
  });
});
`;
      default:
        return `// LORD Generic Testcontainer harness for ${service}
// Use GenericContainer from 'testcontainers' with image: ${service}
`;
    }
  }

  /** Generate a .NET (xUnit) Testcontainers test — requires Docker */
  public generateDotNetContainerTest(service: 'postgres' | 'redis'): string {
    if (service === 'postgres') {
      return `using System;
using System.Threading.Tasks;
using DotNet.Testcontainers.Builders;
using Testcontainers.PostgreSql;
using Xunit;
using Npgsql;

public class DatabaseIntegrationTests : IAsyncLifetime
{
    private readonly PostgreSqlContainer _container = new PostgreSqlBuilder()
        .WithImage("postgres:16-alpine")
        .Build();

    public async Task InitializeAsync() => await _container.StartAsync();
    public async Task DisposeAsync() => await _container.DisposeAsync();

    [Fact]
    public async Task TestConnection_ReturnsSuccess()
    {
        using var conn = new NpgsqlConnection(_container.GetConnectionString());
        await conn.OpenAsync();
        using var cmd = new NpgsqlCommand("SELECT 1", conn);
        var result = await cmd.ExecuteScalarAsync();
        Assert.Equal(1, Convert.ToInt32(result));
    }
}
`;
    }
    return `using System;
using System.Threading.Tasks;
using DotNet.Testcontainers.Builders;
using Testcontainers.Redis;
using Xunit;
using StackExchange.Redis;

public class RedisIntegrationTests : IAsyncLifetime
{
    private readonly RedisContainer _container = new RedisBuilder()
        .WithImage("redis:7-alpine")
        .Build();

    public async Task InitializeAsync() => await _container.StartAsync();
    public async Task DisposeAsync() => await _container.DisposeAsync();

    [Fact]
    public void SetAndGet_Works()
    {
        using var conn = ConnectionMultiplexer.Connect(_container.GetConnectionString());
        var db = conn.GetDatabase();
        db.StringSet("lord:status", "active");
        Assert.Equal("active", db.StringGet("lord:status"));
    }
}
`;
  }

  /** Check whether Docker is available on this machine */
  public async isDockerAvailable(): Promise<boolean> {
    const r = await runCommand('docker', ['info', '--format', 'ok'], { timeoutMs: 10_000 });
    return r.exitCode === 0 && r.stdout.includes('ok');
  }
}
