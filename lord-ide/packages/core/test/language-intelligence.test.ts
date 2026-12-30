import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  detectLanguageContribution,
  detectMonacoLanguage,
  resolveYamlSchema,
  resolveLspSpec,
  resolveLspSpecForFile,
  listLanguageContributions,
  listDapLaunchPresets,
  getLspInstallGuidance,
  ToolProcessManager,
  languageProcessSpecs,
  StdioLspClient,
  LspManager,
  buildDevOpsGraph,
  getOrRefreshDevOpsGraph,
  clearDevOpsGraphCache,
  analyzeGraphImpact,
  graphForFile,
} from '../src/index.js';

describe('language contributions', () => {
  it('detects operational languages by extension and filename', () => {
    expect(detectLanguageContribution('infra/main.tf')?.id).toBe('terraform');
    expect(detectLanguageContribution('Dockerfile')?.id).toBe('dockerfile');
    expect(detectLanguageContribution('app/dockerfile.dev')?.id).toBe('dockerfile');
    expect(detectLanguageContribution('policy/authz.rego')?.id).toBe('rego');
    expect(detectLanguageContribution('queries/errors.promql')?.id).toBe('promql');
    expect(detectLanguageContribution('queries/logs.logql')?.id).toBe('logql');
    expect(detectLanguageContribution('scripts/deploy.sh')?.id).toBe('bash');
    expect(detectLanguageContribution('scripts/deploy.ps1')?.id).toBe('powershell');
    expect(detectLanguageContribution('db/schema.sql')?.id).toBe('sql');
    expect(detectLanguageContribution('config/app.yaml')?.id).toBe('yaml');
    expect(detectLanguageContribution('README.txt')).toBeUndefined();
  });

  it('exposes monaco language ids for every contribution', () => {
    expect(detectMonacoLanguage('main.tf')).toBe('hcl');
    expect(detectMonacoLanguage('Dockerfile')).toBe('dockerfile');
    expect(detectMonacoLanguage('x.rego')).toBe('rego');
    expect(detectMonacoLanguage('x.promql')).toBe('promql');
    expect(detectMonacoLanguage('x.logql')).toBe('logql');
    expect(detectMonacoLanguage('x.ps1')).toBe('powershell');
  });

  it('selects YAML schemas from filename, content, and project context', () => {
    expect(resolveYamlSchema('docker-compose.yml', 'services:\n  app:\n    image: x')).toBe('compose');
    expect(resolveYamlSchema('manifests/deploy.yaml', 'apiVersion: v1\nkind: Pod\n')).toBe('kubernetes');
    expect(resolveYamlSchema('k8s/kustomization.yaml', 'resources:\n  - deploy.yaml')).toBe('kubernetes');
    expect(resolveYamlSchema('charts/app/values.yaml', 'replicas: 2', ['Chart.yaml'])).toBe('helm-values');
    expect(resolveYamlSchema('charts/app/values.yaml', 'replicas: 2')).toBeUndefined();
    expect(resolveYamlSchema('.github/workflows/ci.yml', 'jobs:\n  build:\n    runs-on: ubuntu')).toBe('github-actions');
  });

  it('resolves LSP specs for languages and file paths', () => {
    expect(resolveLspSpec('terraform')?.command).toBe('terraform-ls');
    expect(resolveLspSpecForFile('main.tf')?.command).toBe('terraform-ls');
    expect(resolveLspSpecForFile('Dockerfile')?.command).toBe('docker-langserver');
    expect(resolveLspSpecForFile('policy.rego')?.command).toBe('regal');
    expect(resolveLspSpecForFile('unknown.xyz')).toBeNull();
    expect(resolveLspSpec('plaintext')).toBeNull();
    // YAML schema rules ride along in initialization options
    const yamlLang = listLanguageContributions().find((l) => l.id === 'yaml');
    expect(yamlLang?.lsp?.initializationOptions?.['schemas']).toBeDefined();
    expect(getLspInstallGuidance('main.tf')?.binary).toBe('terraform-ls');
    expect(listDapLaunchPresets().some((p) => p.adapterId === 'debugpy')).toBe(true);
    expect(resolveYamlSchema('charts/app/Chart.yaml', 'name: app')).toBe('helm-chart');
  });
});

describe('LSP client and manager lifecycle', () => {
  it('marks missing binaries as not-installed with install guidance', async () => {
    const manager = new LspManager({ maxRestarts: 2 });
    const client = new StdioLspClient(
      { language: 'terraform', command: 'nonexistent-lsp-binary-lord-test', args: [] },
      tmpdir(),
    );
    await expect(client.start()).rejects.toThrow(/not installed/i);
    expect(client.state).toBe('not-installed');

    // Verify LspManager status exposes install guidance
    const status = manager.getStatus('terraform', tmpdir());
    expect(status?.installGuidance?.binary).toBe('terraform-ls');
    manager.disposeAll();
  });

  it('connects open/change/close, publishes diagnostics, and supports timeout/cancellation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lord-lsp-mock-'));
    try {
      const serverScript = join(root, 'mock-lsp.mjs');
      await writeFile(
        serverScript,
        `
        let buf = Buffer.alloc(0);
        function send(obj) {
          const body = JSON.stringify(obj);
          process.stdout.write('Content-Length: ' + Buffer.byteLength(body, 'utf8') + '\\r\\n\\r\\n' + body);
        }
        process.stdin.on('data', (chunk) => {
          buf = Buffer.concat([buf, chunk]);
          for (;;) {
            const idx = buf.indexOf('\\r\\n\\r\\n');
            if (idx === -1) return;
            const hdr = buf.slice(0, idx).toString('ascii');
            const m = /Content-Length:\\s*(\\d+)/i.exec(hdr);
            if (!m) { buf = buf.slice(idx + 4); continue; }
            const len = Number(m[1]);
            if (buf.length < idx + 4 + len) return;
            const msg = JSON.parse(buf.slice(idx + 4, idx + 4 + len).toString('utf8'));
            buf = buf.slice(idx + 4 + len);
            if (msg.method === 'initialize') {
              send({ jsonrpc: '2.0', id: msg.id, result: { capabilities: {} } });
            } else if (msg.method === 'textDocument/didOpen' || msg.method === 'textDocument/didChange') {
              send({
                jsonrpc: '2.0',
                method: 'textDocument/publishDiagnostics',
                params: {
                  uri: msg.params.textDocument.uri,
                  diagnostics: [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 4 } }, severity: 1, message: 'mock error' }],
                },
              });
            } else if (msg.method === 'textDocument/hover') {
              // intentionally slow if line === 99 to test timeout/abort
              if (msg.params.position.line === 99) return;
              send({ jsonrpc: '2.0', id: msg.id, result: { contents: [{ value: 'hover ok' }] } });
            }
          }
        });
        `,
      );

      const client = new StdioLspClient(
        { language: 'terraform', command: process.execPath, args: [serverScript] },
        root,
      );
      await client.start();
      expect(client.state).toBe('ready');

      // didChange auto-opens if didOpen wasn't called yet
      client.didChange('main.tf', 'resource "x" "y" {}');
      await new Promise((r) => setTimeout(r, 150));
      expect(client.getDiagnostics('main.tf')).toHaveLength(1);

      const hover = (await client.hover('main.tf', 0, 0)) as { contents: Array<{ value: string }> };
      expect(hover.contents[0]!.value).toBe('hover ok');

      // Timeout/cancellation on hung request
      const ac = new AbortController();
      setTimeout(() => ac.abort(), 50);
      await expect(client.hover('main.tf', 99, 0, ac.signal)).rejects.toThrow(/cancelled/i);

      // didClose clears diagnostics
      client.didClose('main.tf');
      expect(client.getDiagnostics('main.tf')).toHaveLength(0);

      client.dispose();
      expect(client.state).toBe('stopped');
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});

describe('tool process manager', () => {
  it('tracks workspace-isolated process records and restart budget', async () => {
    const states: string[] = [];
    const manager = new ToolProcessManager({
      maxRestarts: 1,
      restartDelayMs: 1,
      onStateChange: (r) => states.push(`${r.id}:${r.state}`),
    });
    const specs = languageProcessSpecs('terraform', 'C:\\repo');
    expect(specs.length).toBeGreaterThan(0);
    const started = await manager.start(specs[0]!);
    expect(started.state).toBe('running');
    expect(started.workspaceRoot).toBe('C:\\repo');

    const restarted = await manager.restart(started.id);
    expect(restarted?.restartCount).toBe(1);
    const exhausted = await manager.restart(started.id);
    expect(exhausted?.state).toBe('failed');
    expect(exhausted?.lastError).toContain('Restart limit');

    manager.stop(started.id);
    expect(manager.get(started.id)?.state).toBe('stopped');
    manager.disposeAll();
    expect(manager.list()).toHaveLength(0);
    expect(states.length).toBeGreaterThan(0);
  });

  it('produces no process specs for languages without lsp/dap', () => {
    expect(languageProcessSpecs('logql', 'C:\\repo')).toHaveLength(0);
  });
});

describe('devops evidence graph', () => {
  it('links code env reads to compose env writes and terraform outputs with locations', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lord-graph-'));
    try {
      await mkdir(join(root, 'src'), { recursive: true });
      await mkdir(join(root, 'infra'), { recursive: true });
      await mkdir(join(root, 'k8s'), { recursive: true });
      await mkdir(join(root, 'queries'), { recursive: true });

      await writeFile(
        join(root, 'src', 'db.ts'),
        `import { config } from './config';\nexport const url = process.env.DATABASE_URL;\n`,
      );
      await writeFile(
        join(root, 'docker-compose.yml'),
        `services:\n  api:\n    image: app:latest\n    environment:\n      - DATABASE_URL=postgres://db:5432/app\n`,
      );
      await writeFile(
        join(root, 'infra', 'main.tf'),
        `output "database_url" {\n  value = "postgres://db:5432/app"\n}\nresource "aws_s3_bucket" "logs" {}\n`,
      );
      await writeFile(
        join(root, 'k8s', 'deploy.yaml'),
        `apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  template:\n    spec:\n      containers:\n        - name: api\n          env:\n            - name: DATABASE_URL\n`,
      );
      await writeFile(join(root, 'queries', 'x.promql'), '');

      const graph = await buildDevOpsGraph(root);
      expect(graph.summary.filesScanned).toBeGreaterThanOrEqual(4);

      const envNode = graph.nodes.find((n) => n.kind === 'environment-variable' && n.label === 'DATABASE_URL');
      expect(envNode).toBeDefined();

      const edges = graph.edges.filter((e) => e.to === envNode!.id || e.from === envNode!.id);
      const kinds = edges.map((e) => e.kind);
      expect(kinds).toContain('env-read');
      expect(kinds).toContain('env-write');

      // every edge carries file+line evidence
      for (const edge of edges) {
        expect(edge.evidence.length).toBeGreaterThan(0);
        expect(edge.evidence[0]!.file).toBeTruthy();
        expect(edge.evidence[0]!.line).toBeGreaterThan(0);
      }

      const composeEdge = edges.find((e) => e.kind === 'env-write' && e.evidence[0]!.file === 'docker-compose.yml');
      expect(composeEdge?.confidence).toBe('explicit');

      const tfOutput = graph.nodes.find((n) => n.kind === 'terraform-output' && n.label === 'database_url');
      expect(tfOutput).toBeDefined();

      const k8sResource = graph.nodes.find((n) => n.kind === 'kubernetes-resource' && n.label.includes('Deployment'));
      expect(k8sResource).toBeDefined();

      const fileEdges = graphForFile(graph, 'docker-compose.yml');
      expect(fileEdges.length).toBeGreaterThan(0);

      // Incremental cache: second run hits cache without rescanning unchanged files
      clearDevOpsGraphCache(root);
      const cold = await getOrRefreshDevOpsGraph(root);
      expect(cold.summary.incremental).toBe(false);
      expect(cold.summary.cacheMisses).toBeGreaterThan(0);

      const warm = await getOrRefreshDevOpsGraph(root);
      expect(warm.summary.incremental).toBe(true);
      expect(warm.summary.cacheHits).toBe(warm.summary.filesScanned);
      expect(warm.summary.cacheMisses).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('extracts Helm, Prometheus, and dashboard links, separates suggestions from facts, and recommends checks', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lord-graph-stack-'));
    try {
      await mkdir(join(root, 'src'), { recursive: true });
      await mkdir(join(root, 'helm'), { recursive: true });
      await mkdir(join(root, 'infra'), { recursive: true });
      await mkdir(join(root, 'monitoring'), { recursive: true });

      await writeFile(join(root, 'src', 'server.ts'), 'export const db = process.env.DATABASE_URL;\n');
      await writeFile(
        join(root, 'docker-compose.yml'),
        'services:\n  api:\n    image: lord-api:dev\n    environment:\n      - DATABASE_URL=postgres://localhost/app\n',
      );
      await writeFile(
        join(root, 'helm', 'values.yaml'),
        'image:\n  repository: lord-api\n  tag: v1\nenv:\n  DATABASE_URL: postgres://prod/app\n',
      );
      await writeFile(join(root, 'infra', 'variables.tf'), 'variable "database_url" {\n  type = string\n}\n');
      await writeFile(
        join(root, 'monitoring', 'prometheus.yml'),
        'scrape_configs:\n  - job_name: api\n    metrics_path: /metrics\n',
      );
      await writeFile(
        join(root, 'monitoring', 'dashboard.json'),
        JSON.stringify({ panels: [{ targets: [{ expr: 'rate(http_requests_total[5m])' }] }] }),
      );

      const graph = await buildDevOpsGraph(root);
      const inferredEdges = graph.edges.filter((e) => e.inferred === true && e.confidence === 'inferred');
      expect(inferredEdges.length).toBeGreaterThan(0);

      const impact = analyzeGraphImpact(graph, ['docker-compose.yml']);
      const impactedPaths = impact.impactedFiles.map((f) => f.file);
      expect(impactedPaths).toContain('src/server.ts');
      expect(impactedPaths).toContain('helm/values.yaml');

      const toolIds = impact.recommendations.map((r) => r.toolId);
      expect(toolIds).toContain('docker.compose_config');
      expect(toolIds).toContain('runner.exec');
      expect(toolIds).toContain('security.trivy_fs');
      for (const rec of impact.recommendations) {
        expect(rec.supportingFiles.length).toBeGreaterThan(0);
        expect(rec.evidence.length).toBeGreaterThan(0);
      }
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('does not invent relationships for unparseable files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lord-graph-empty-'));
    try {
      await writeFile(join(root, 'notes.txt'), 'nothing here');
      const graph = await buildDevOpsGraph(root);
      expect(graph.edges).toHaveLength(0);
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
});
