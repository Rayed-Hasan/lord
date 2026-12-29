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
  ToolProcessManager,
  languageProcessSpecs,
  buildDevOpsGraph,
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
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('does not invent relationships for unparseable files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'lord-graph-empty-'));
    try {
      await writeFile(join(root, 'notes.txt'), 'nothing here');
      const graph = await buildDevOpsGraph(root);
      expect(graph.edges).toHaveLength(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
