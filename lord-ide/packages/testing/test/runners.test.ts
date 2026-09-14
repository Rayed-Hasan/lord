import { describe, it, expect } from 'vitest';
import { runCommand, PlaywrightRunner, TestcontainersRunner, parsePlaywrightJson } from '../src/index.js';

describe('runCommand', () => {
  it('captures stdout and exit code', async () => {
    const r = await runCommand(process.execPath, ['-e', 'console.log("lord-ok")'], { timeoutMs: 30_000 });
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain('lord-ok');
    expect(r.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('captures non-zero exit codes', async () => {
    const r = await runCommand(process.execPath, ['-e', 'process.exit(3)'], { timeoutMs: 30_000 });
    expect(r.exitCode).toBe(3);
  });

  it('times out long commands', async () => {
    const r = await runCommand(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeoutMs: 1_500 });
    expect(r.exitCode).toBe(124);
    expect(r.stderr).toContain('Timed out');
  }, 15_000);
});

describe('parsePlaywrightJson', () => {
  it('parses a report embedded in mixed output', () => {
    const report = JSON.stringify({
      stats: { expected: 5, unexpected: 1, skipped: 2 },
      suites: [{ specs: [{ title: 'a', ok: false, tests: [{ results: [{ error: { message: 'boom' } }] }] }] }],
    });
    const parsed = parsePlaywrightJson(`noise before\n${report}\nnoise after`);
    expect(parsed?.stats?.expected).toBe(5);
    expect(parsed?.suites?.[0]?.specs?.[0]?.title).toBe('a');
  });

  it('returns null on garbage', () => {
    expect(parsePlaywrightJson('no json here')).toBeNull();
  });
});

describe('generators', () => {
  const pw = new PlaywrightRunner();
  const tc = new TestcontainersRunner();

  it('generates a playwright spec', () => {
    const spec = pw.generateTestScript('login flow', 'http://localhost:3000/login');
    expect(spec).toContain("@playwright/test");
    expect(spec).toContain('page.goto');
    expect(spec).toContain('http://localhost:3000/login');
  });

  it('generates a playwright config', () => {
    const cfg = pw.generateConfig('http://localhost:5173');
    expect(cfg).toContain('defineConfig');
    expect(cfg).toContain('chromium');
    expect(cfg).toContain('firefox');
    expect(cfg).toContain('webkit');
  });

  it('generates node container tests', () => {
    expect(tc.generateNodeContainerTest('postgres')).toContain('PostgreSqlContainer');
    expect(tc.generateNodeContainerTest('redis')).toContain('redis:7-alpine');
  });

  it('generates .NET container tests', () => {
    expect(tc.generateDotNetContainerTest('postgres')).toContain('PostgreSqlBuilder');
    expect(tc.generateDotNetContainerTest('redis')).toContain('RedisBuilder');
  });
});
