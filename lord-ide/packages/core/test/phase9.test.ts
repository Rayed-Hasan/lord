import { describe, it, expect } from 'vitest';
import {
  TelemetryBuffer,
  PerformanceMonitor,
  buildDashboard,
  STARTUP_BUDGET_MS,
  INPUT_LATENCY_BUDGET_MS,
} from '../src/telemetry/index.js';
import {
  PermissionManager,
  matchesGlob,
  DEFAULT_PERMISSION_RULES,
} from '../src/permission/index.js';
import {
  extractImports,
  layerOf,
  checkArchitecture,
  contentViolations,
  formatReport,
  LORD_ARCHITECTURE_POLICY,
} from '../src/architecture/index.js';
import {
  indexWorkspace,
  reindexWorkspace,
  searchIndex,
  isIgnoredDir,
  isIgnoredFile,
  toRepoPath,
  readIndexableText,
} from '../src/indexer/index.js';
import {
  CrashReporter,
  redactSecrets,
  actionableHint,
  collectSystemSpecs,
} from '../src/diagnostics/index.js';
import { mkdtemp, mkdir, writeFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

// ─── Phase 9.2 — Performance telemetry ───────────────────────────────────────

describe('performance telemetry (Phase 9.2 / 10.9)', () => {
  it('buffers events and applies the retention cap', () => {
    let now = 1000;
    const buf = new TelemetryBuffer({ maxEvents: 3, now: () => now });
    buf.record('a', 1);
    now = 2000;
    buf.record('b', 2);
    now = 3000;
    buf.record('c', 3);
    now = 4000;
    buf.record('d', 4);
    const snap = buf.snapshot();
    expect(snap).toHaveLength(3);
    expect(snap.map((e) => e.name)).toEqual(['b', 'c', 'd']);
  });

  it('drops events outside the max-age window', () => {
    let now = 0;
    const buf = new TelemetryBuffer({ maxAgeMs: 1000, now: () => now });
    buf.record('old', 1);
    now = 1500;
    buf.record('new', 2);
    expect(buf.snapshot().map((e) => e.name)).toEqual(['new']);
  });

  it('times sync and async operations', async () => {
    let now = 0;
    const buf = new TelemetryBuffer({ now: () => now });
    now = 10;
    const result = buf.time('work', () => {
      now = 60;
      return 'ok';
    });
    expect(result).toBe('ok');
    expect(buf.snapshot()[0]).toMatchObject({ name: 'work', value: 50 });

    now = 100;
    await buf.timeAsync('asyncWork', async () => {
      now = 250;
    });
    expect(buf.snapshot()[1]).toMatchObject({ name: 'asyncWork', value: 150 });
  });

  it('never flushes while opted out (10.9 privacy gate)', async () => {
    const flushed: unknown[] = [];
    const buf = new TelemetryBuffer({
      enabled: false,
      reporter: (events) => {
        flushed.push(events);
      },
    });
    buf.record('x', 1);
    expect(await buf.flush()).toBe(0);
    expect(flushed).toHaveLength(0);
    // opt in → flush forwards and clears the batch
    buf.setEnabled(true);
    expect(await buf.flush()).toBe(1);
    expect(flushed).toHaveLength(1);
    expect(buf.snapshot()).toHaveLength(0);
  });

  it('records startup within the <2s budget and input latency within a frame', () => {
    let now = 0;
    const buf = new TelemetryBuffer({ now: () => now });
    const monitor = new PerformanceMonitor(buf, () => now);

    expect(monitor.recordStartup({ timeToInteractiveMs: 1800, moduleLoadMs: 900, workspaceRestoreMs: 200 })).toBe(true);
    expect(monitor.recordStartup({ timeToInteractiveMs: 2500, moduleLoadMs: 2000, workspaceRestoreMs: 300 })).toBe(false);
    expect(monitor.getStartup()!.timeToInteractiveMs).toBe(2500);

    now = 0;
    monitor.markInput('typing');
    now = 10;
    expect(monitor.markFrame('typing')).toBe(true); // 10ms < 16.7ms
    now = 0;
    monitor.markInput('typing');
    now = 40;
    expect(monitor.markFrame('typing')).toBe(false); // dropped frame

    monitor.sampleMemory();
    const names = buf.snapshot().map((e) => e.name);
    expect(names).toContain('ide.startup.tti');
    expect(names).toContain('editor.input.latency');
    expect(names).toContain('ide.memory.heapUsed');
    expect(STARTUP_BUDGET_MS).toBe(2000);
    expect(INPUT_LATENCY_BUDGET_MS).toBeCloseTo(16.7, 1);
  });

  it('builds an opt-in dashboard with percentiles and budget verdicts', () => {
    let now = 0;
    const buf = new TelemetryBuffer({ now: () => now });
    for (let i = 0; i < 100; i++) {
      now = i;
      buf.record('editor.input.latency', i); // 0..99ms
    }
    buf.record('ide.startup.tti', 1500);
    buf.record('ide.memory.heapUsed', 512 * 1024 * 1024);

    const dash = buildDashboard(buf, true);
    expect(dash.optedIn).toBe(true);
    expect(dash.totalEvents).toBe(102);
    const latency = dash.metrics.find((m) => m.name === 'editor.input.latency')!;
    expect(latency.unit).toBe('ms');
    expect(latency.p95).toBeGreaterThan(90);
    expect(dash.startup.ttiMs).toBe(1500);
    expect(dash.startup.withinBudget).toBe(true);
    expect(dash.input.withinBudget).toBe(false); // p95 of 0..99 is way over 16.7
    const heap = dash.metrics.find((m) => m.name === 'ide.memory.heapUsed')!;
    expect(heap.unit).toBe('bytes');

    const off = buildDashboard(new TelemetryBuffer(), false);
    expect(off.optedIn).toBe(false);
    expect(off.totalEvents).toBe(0);
    expect(off.startup.withinBudget).toBeNull();
  });
});

// ─── Phase 9.4 — Permission system ───────────────────────────────────────────

describe('permission system (Phase 9.4)', () => {
  it('glob-matches *, **, ? and brace alternation', () => {
    expect(matchesGlob('**/*.pem', 'certs/server.pem')).toBe(true);
    expect(matchesGlob('**/*.pem', 'server.pem')).toBe(true);
    expect(matchesGlob('**/*.pem', 'server.crt')).toBe(false);
    expect(matchesGlob('src/*.ts', 'src/a.ts')).toBe(true);
    expect(matchesGlob('src/*.ts', 'src/nested/a.ts')).toBe(false);
    expect(matchesGlob('src/**/*.ts', 'src/nested/a.ts')).toBe(true);
    expect(matchesGlob('file?.txt', 'file1.txt')).toBe(true);
    expect(matchesGlob('file?.txt', 'file10.txt')).toBe(false);
    expect(matchesGlob('**/{.env,.env.*}', '.env.production')).toBe(true);
    expect(matchesGlob('**/{.env,.env.*}', 'app.env')).toBe(false);
    // regex metacharacters in the pattern stay literal
    expect(matchesGlob('a+b.txt', 'a+b.txt')).toBe(true);
    expect(matchesGlob('a+b.txt', 'aab.txt')).toBe(false);
  });

  it('denies secret files regardless of approval prompt', async () => {
    const manager = new PermissionManager({
      approve: async () => ({ decision: 'allow', remember: true }),
    });
    const verdict = await manager.request({
      kind: 'file-write',
      target: '/repo/.env',
      actor: 'hans',
      reason: 'update env',
    });
    expect(verdict.decision).toBe('deny');
    expect(verdict.ruleId).toBe('deny-secrets');
    // the prompt was never shown for a hard deny
    expect(manager.promptHistory()).toHaveLength(0);
  });

  it('prompts the user for ungated actions and can remember the choice', async () => {
    const prompts: string[] = [];
    const manager = new PermissionManager({
      approve: async (req) => {
        prompts.push(req.target);
        return { decision: 'allow', remember: true };
      },
    });
    const first = await manager.request({
      kind: 'file-write',
      target: '/repo/src/app.ts',
      actor: 'hans',
    });
    expect(first.decision).toBe('allow');
    expect(first.remembered).toBe(true);
    expect(prompts).toEqual(['/repo/src/app.ts']);

    // remembered → second identical request does not prompt again
    const second = await manager.request({
      kind: 'file-write',
      target: '/repo/src/app.ts',
      actor: 'hans',
    });
    expect(second.decision).toBe('allow');
    expect(prompts).toHaveLength(1);
    expect(manager.promptHistory()).toHaveLength(1);
  });

  it('fails closed with no prompt wired (headless/CI)', async () => {
    const manager = new PermissionManager();
    const verdict = await manager.request({ kind: 'network', target: 'https://api.example.com', actor: 'ray' });
    expect(verdict.decision).toBe('deny');
    expect(verdict.ruleId).toBe('no-prompt');
  });

  it('supports session vs persistent rule scopes and persistence hooks', async () => {
    const saved: unknown[] = [];
    const store = {
      load: () => [
        { id: 'persisted', kind: 'command' as const, pattern: 'git push', decision: 'allow' as const, scope: 'persistent' as const },
      ],
      save: (rules: unknown[]) => {
        saved.push(rules);
      },
    };
    const manager = new PermissionManager({ store, rules: [] });
    await manager.init();
    expect(manager.listRules().map((r) => r.id)).toContain('persisted');
    expect(await manager.allowed({ kind: 'command', target: 'git push', actor: 'ray' })).toBe(true);

    manager.addRule({
      id: 'deny-prod',
      kind: 'network',
      pattern: 'https://prod.example.com/**',
      decision: 'deny',
      scope: 'persistent',
    });
    expect(saved.length).toBeGreaterThan(0);
    expect(await manager.allowed({ kind: 'network', target: 'https://prod.example.com/db', actor: 'ray' })).toBe(false);
    manager.removeRule('deny-prod');
    expect(manager.listRules().some((r) => r.id === 'deny-prod')).toBe(false);
  });

  it('scopes rules to a specific actor when set', async () => {
    const manager = new PermissionManager({
      rules: [
        { id: 'only-test', kind: 'command', pattern: 'docker *', decision: 'allow', scope: 'session', actor: 'hachi' },
      ],
    });
    expect(await manager.allowed({ kind: 'command', target: 'docker ps', actor: 'hachi' })).toBe(true);
    expect(await manager.allowed({ kind: 'command', target: 'docker ps', actor: 'hans' })).toBe(false);
  });

  it('ships zero-trust defaults', () => {
    expect(DEFAULT_PERMISSION_RULES.some((r) => r.decision === 'deny')).toBe(true);
  });
});

// ─── Phase 9.7 — Architecture enforcement ────────────────────────────────────

describe('architecture enforcement (Phase 9.7)', () => {
  it('extracts static, dynamic, and re-export imports', () => {
    const source = `
      import fs from 'fs';
      import { a } from './a.js';
      import type { B } from './b.js';
      export * from './c.js';
      import('./dynamic.js').then(() => {});
      import 'styles.css';
    `;
    const imports = extractImports(source);
    expect(imports).toEqual(
      expect.arrayContaining(['fs', './a.js', './b.js', './c.js', './dynamic.js', 'styles.css']),
    );
  });

  it('resolves file → layer by glob', () => {
    expect(layerOf('packages/core/src/x.ts', LORD_ARCHITECTURE_POLICY)).toBe('core');
    expect(layerOf('packages/ui/src/x.ts', LORD_ARCHITECTURE_POLICY)).toBe('shared');
    expect(layerOf('apps/web/src/x.ts', LORD_ARCHITECTURE_POLICY)).toBe('apps');
    expect(layerOf('random/file.ts', LORD_ARCHITECTURE_POLICY)).toBe('');
  });

  it('flags layer violations when core imports from shared', () => {
    const files = [
      { path: 'packages/core/src/x.ts', content: `import { Button } from '@lord/ui';` },
      { path: 'packages/ui/src/y.ts', content: `import { generateId } from '@lord/core';` },
    ];
    // resolve @lord/* to their package paths
    const resolve = (spec: string): string | undefined => {
      const m = /^@lord\/([^/]+)/.exec(spec);
      return m ? `packages/${m[1]}/src/index.ts` : undefined;
    };
    const report = checkArchitecture(
      files.map((f) => ({ path: f.path, imports: extractImports(f.content), content: f.content })),
      LORD_ARCHITECTURE_POLICY,
      resolve,
    );
    expect(report.pass).toBe(false);
    expect(report.violations.some((v) => v.ruleId === 'layer:core->shared')).toBe(true);
    // shared → core is allowed
    expect(report.violations.some((v) => v.ruleId === 'layer:shared->core')).toBe(false);
    expect(formatReport(report)).toContain('layer:core->shared');
  });

  it('flags forbidden imports and content rules', () => {
    const files = [
      {
        path: 'packages/core/src/x.ts',
        imports: ['@lord/core/dist/index.js', '@lord/testing/test/x'],
        content: `console.log('hi');\nconst v: any = 1;\n`,
      },
    ];
    const report = checkArchitecture(files, LORD_ARCHITECTURE_POLICY);
    expect(report.pass).toBe(false);
    const ids = report.violations.map((v) => v.ruleId);
    expect(ids).toContain('no-core-deep-imports');
    expect(ids).toContain('no-test-in-src');
    expect(ids).toContain('no-console-in-library');
    expect(ids).toContain('no-any-cast');
  });

  it('detects hardcoded secrets anywhere', () => {
    const violations = contentViolations(
      {
        path: 'apps/web/src/thing.ts',
        imports: [],
        content: `const api_key = "sk-abcdef1234567890secret";`,
      },
      LORD_ARCHITECTURE_POLICY,
    );
    expect(violations.map((v) => v.ruleId)).toContain('no-hardcoded-secrets');
  });

  it('passes clean files', () => {
    const report = checkArchitecture(
      [{ path: 'packages/core/src/clean.ts', imports: [], content: `export const x = 1;` }],
      LORD_ARCHITECTURE_POLICY,
    );
    expect(report.pass).toBe(true);
    expect(report.filesChecked).toBe(1);
    expect(formatReport(report)).toContain('0 violation(s)');
  });
});

// ─── Phase 9.8 — Memory-efficient large-project indexer ───────────────────

describe('workspace indexer (Phase 9.8)', () => {
  let root: string;

  const makeTree = async (): Promise<string> => {
    const dir = await mkdtemp(join(tmpdir(), 'lord-idx-'));
    await mkdir(join(dir, 'src'), { recursive: true });
    await mkdir(join(dir, 'node_modules', 'dep'), { recursive: true });
    await mkdir(join(dir, 'dist'), { recursive: true });
    await writeFile(join(dir, 'src', 'a.ts'), 'export const a = 1;');
    await writeFile(join(dir, 'src', 'b.ts'), 'export const b = 2;');
    await writeFile(join(dir, 'package.json'), '{}');
    await writeFile(join(dir, 'src', 'bundle.min.js'), 'var x=1');
    await writeFile(join(dir, 'node_modules', 'dep', 'index.js'), 'x');
    await writeFile(join(dir, 'dist', 'out.js'), 'y');
    return dir;
  };

  it('prunes vendor/build dirs before descending', async () => {
    root = await makeTree();
    try {
      const { files, stats } = await indexWorkspace(root, {
        ignoreFileSuffixes: ['*.min.js'],
      });
      const paths = Array.from(files.keys());
      expect(paths).toContain('src/a.ts');
      expect(paths).toContain('package.json');
      expect(paths.some((p) => p.includes('node_modules'))).toBe(false);
      expect(paths.some((p) => p.includes('dist/'))).toBe(false);
      expect(paths).not.toContain('src/bundle.min.js');
      expect(stats.dirsPruned).toBeGreaterThanOrEqual(2);
      expect(stats.filesSkipped).toBeGreaterThanOrEqual(1);
      expect(stats.indexBytes).toBeGreaterThan(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('honors the maxFiles hard cap', async () => {
    root = await makeTree();
    try {
      const { files } = await indexWorkspace(root, { maxFiles: 2 });
      expect(files.size).toBeLessThanOrEqual(2);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('reuses unchanged entries on incremental reindex', async () => {
    root = await makeTree();
    try {
      const first = await indexWorkspace(root);
      const priorA = first.files.get('src/a.ts')!;

      await new Promise((r) => setTimeout(r, 20));
      await writeFile(join(root, 'src', 'a.ts'), 'export const a = 42;'); // changed

      const second = await reindexWorkspace(root, first.files);
      expect(second.files.get('src/a.ts')).not.toEqual(priorA);
      expect(second.files.get('src/b.ts')).toEqual(first.files.get('src/b.ts')); // unchanged reused
      expect(second.changed).toContain('src/a.ts');
      expect(second.changed).not.toContain('src/b.ts');
      expect(second.removed).toEqual([]);

      // remove a file → reported as removed
      await rm(join(root, 'src', 'b.ts'));
      const third = await reindexWorkspace(root, second.files);
      expect(third.removed).toContain('src/b.ts');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('searches with basename-first ranking', async () => {
    root = await makeTree();
    try {
      const { files } = await indexWorkspace(root);
      const results = searchIndex(files, 'a.ts');
      expect(results[0]!.path).toBe('src/a.ts');
      expect(searchIndex(files, 'nomatch')).toHaveLength(0);
      expect(searchIndex(files, '', 1).length).toBeLessThanOrEqual(1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('classifies ignores and normalizes repo paths', () => {
    expect(isIgnoredDir('node_modules')).toBe(true);
    expect(isIgnoredDir('custom-cache', ['custom-cache'])).toBe(true);
    expect(isIgnoredDir('src')).toBe(false);
    expect(isIgnoredFile('app.min.js', ['*.min.js'])).toBe(true);
    expect(isIgnoredFile('app.js', ['*.min.js'])).toBe(false);
    expect(toRepoPath('/repo', '/repo/src/a.ts')).toBe('src/a.ts');
  });

  it('refuses binary and oversized files in readIndexableText', async () => {
    root = await mkdtemp(join(tmpdir(), 'lord-txt-'));
    try {
      const okPath = join(root, 'ok.ts');
      const binPath = join(root, 'bin.dat');
      const bigPath = join(root, 'big.ts');
      await writeFile(okPath, 'export {};');
      await writeFile(binPath, Buffer.from([0x00, 0x01, 0x02]));
      await writeFile(bigPath, 'x'.repeat(500));

      expect(await readIndexableText(okPath)).toContain('export');
      expect(await readIndexableText(binPath)).toBeNull();
      expect(await readIndexableText(bigPath, 100)).toBeNull(); // over size cap
      expect(await readIndexableText(join(root, 'missing.ts'))).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// ─── Phase 9.10 — Crash reporting & diagnostics ─────────────────────────

describe('crash reporting & diagnostics (Phase 9.10)', () => {
  it('redacts credentials, keys, emails, and home dirs', () => {
    const input = [
      'key sk-abcdef1234567890 leaked',
      'token ghp_abcdefghijklmnopqrstuv',
      'aws AKIA1234567890ABCDEF',
      'slack xoxb-1234567890-abcdef',
      'mail dev@example.com',
      'path /Users/rayed/projects/secret',
      'win C:\\Users\\rayed\\AppData',
      "auth: 'Bearer abc.def.ghi'",
      '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
    ].join('\n');
    const out = redactSecrets(input);
    expect(out).not.toContain('sk-abcdef1234567890');
    expect(out).not.toContain('ghp_abcdefghijklmnopqrstuv');
    expect(out).not.toContain('AKIA1234567890ABCDEF');
    expect(out).not.toContain('xoxb-1234567890-abcdef');
    expect(out).not.toContain('dev@example.com');
    expect(out).not.toContain('/Users/rayed');
    expect(out).not.toContain('C:\\Users\\rayed');
    expect(out).not.toContain('Bearer abc.def.ghi');
    expect(out).not.toContain('BEGIN PRIVATE KEY');
    expect(out).toContain('[redacted]');
  });

  it('derives actionable hints by failure class', () => {
    expect(actionableHint('uncaughtException', 'EACCES: permission denied')).toContain('permission');
    expect(actionableHint('uncaughtException', 'JavaScript heap out of memory')).toContain('heap');
    expect(actionableHint('uncaughtException', "Cannot find module 'x'")).toContain('pnpm install');
    expect(actionableHint('uncaughtException', 'connect ECONNREFUSED 127.0.0.1:80')).toContain('Network');
    expect(actionableHint('unhandledRejection', 'something')).toContain('promise rejection');
    expect(actionableHint('manual', 'mystery')).toContain('github.com');
  });

  it('collects system specs', () => {
    const specs = collectSystemSpecs('0.2.0');
    expect(specs.appVersion).toBe('0.2.0');
    expect(specs.platform.length).toBeGreaterThan(0);
    expect(specs.cpus).toBeGreaterThan(0);
    expect(specs.totalMemoryBytes).toBeGreaterThan(0);
  });

  it('captures redacted dumps with recent-event context', () => {
    const reporter = new CrashReporter({ appVersion: '0.2.0' });
    reporter.attachEventTrail();
    reporter.recordEvent('agent.session.start', 'code');
    reporter.recordEvent('file.open', '/Users/rayed/.env');

    const err = new Error('boom with key sk-abcdef1234567890');
    const dump = reporter.capture(err, 'manual');

    expect(dump.kind).toBe('manual');
    expect(dump.message).not.toContain('sk-abcdef1234567890');
    expect(dump.actionable.length).toBeGreaterThan(0);
    expect(dump.recentEvents.map((e) => e.event)).toContain('agent.session.start');
    expect(JSON.stringify(dump.recentEvents)).not.toContain('/Users/rayed');
    expect(reporter.list()).toHaveLength(1);
    expect(reporter.latest()!.id).toBe(dump.id);
    reporter.detachEventTrail();
  });

  it('formats a shareable markdown report', () => {
    const reporter = new CrashReporter({ appVersion: '0.3.0' });
    const dump = reporter.capture(new Error('kaput'), 'uncaughtException');
    const md = CrashReporter.formatReport(dump);
    expect(md).toContain('LORD IDE Crash Report');
    expect(md).toContain('kaput');
    expect(md).toContain('0.3.0');
    expect(md).toContain('### Suggested action');
  });

  it('uploads only with consent (opt-in gate)', async () => {
    const uploaded: string[] = [];
    const reporter = new CrashReporter({
      upload: (d) => {
        uploaded.push(d.id);
      },
    });
    reporter.capture(new Error('x'));
    expect(await reporter.uploadPending(false)).toBe(0);
    expect(uploaded).toHaveLength(0);
    expect(await reporter.uploadPending(true)).toBe(1);
    expect(uploaded).toHaveLength(1);
  });

  it('captures unhandled rejections through install()', async () => {
    const reporter = new CrashReporter();
    const uninstall = reporter.install();
    try {
      process.emit('unhandledRejection', new Error('rejected!'), Promise.resolve());
      expect(reporter.latest()?.kind).toBe('unhandledRejection');
      expect(reporter.latest()?.message).toContain('rejected!');
    } finally {
      uninstall();
    }
  });
});
