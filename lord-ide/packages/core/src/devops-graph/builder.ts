import { readFile, readdir, stat } from 'fs/promises';
import { join, relative, resolve } from 'path';
import { parse as parseYaml } from 'yaml';
import { detectLanguageContribution, detectMonacoLanguage } from '../language-intelligence/contributions.js';
import type { DevOpsGraph, GraphEdge, GraphNode, SourceLocation } from './types.js';

const IGNORED_DIRS = new Set(['node_modules', '.git', '.next', '.turbo', 'dist', 'build', 'target', 'coverage', 'vendor']);
const MAX_FILE_SIZE = 512 * 1024;
const ENV_PATTERN = /(?:process\.env\s*(?:\.\s*|\[\s*['"]?))([A-Z][A-Z0-9_]{2,})|(?:os\.environ\s*(?:\.\s*get\s*\(\s*|\[\s*['"]?))([A-Z][A-Z0-9_]{2,})|(?:getenv\s*\(\s*|env\(\s*|\$\{\s*)([A-Z][A-Z0-9_]{2,})/g;
const TF_OUTPUT_PATTERN = /^output\s+"([^"]+)"\s*\{/gm;
const TF_VAR_PATTERN = /^variable\s+"([^"]+)"\s*\{/gm;
const TF_RESOURCE_PATTERN = /^resource\s+"([^"]+)"\s+"([^"]+)"\s*\{/gm;
const K8S_KIND_PATTERN = /^kind:\s*([A-Za-z0-9]+)/gm;
const K8S_NAME_PATTERN = /^\s*name:\s*([A-Za-z0-9_.-]+)/gm;
const K8S_ENV_PATTERN = /^\s*-?\s*name:\s*([A-Z][A-Z0-9_]*)\s*$/gm;
const SQL_TABLE_PATTERN = /\b(?:from|join|into|update)\s+([A-Za-z_][A-Za-z0-9_.]*)/gi;
const PROMQL_METRIC_PATTERN = /\b([a-zA-Z_:][a-zA-Z0-9_:]*)\s*[{(]/g;
const LOGQL_STREAM_PATTERN = /\{\s*([^}]+)\}/g;

export interface FileRecord {
  rel: string;
  abs: string;
  language: string;
  content: string;
  mtimeMs?: number;
  size?: number;
}

export interface CrossFileReference {
  basename: string;
  line: number;
  snippet: string;
}

export function extractCrossFileReferences(
  rel: string,
  content: string,
  uniqueTargetBasenames: string[],
): CrossFileReference[] {
  const ownBasename = rel.split('/').pop() ?? rel;
  const refs: CrossFileReference[] = [];
  for (const basename of uniqueTargetBasenames) {
    if (basename === ownBasename) continue;
    const index = content.indexOf(basename);
    if (index < 0) continue;
    refs.push({
      basename,
      line: content.slice(0, index).split('\n').length,
      snippet: content.slice(content.lastIndexOf('\n', index - 1) + 1, content.indexOf('\n', index) === -1 ? content.length : content.indexOf('\n', index)).trim().slice(0, 160),
    });
  }
  return refs;
}

function nodeId(kind: GraphNode['kind'], key: string): string {
  return `${kind}:${key}`;
}

function edgeId(from: string, to: string, kind: string): string {
  return `${from}->${to}:${kind}`;
}

function upsertNode(nodes: Map<string, GraphNode>, node: GraphNode): void {
  if (!nodes.has(node.id)) nodes.set(node.id, node);
}

function addEdge(edges: Map<string, GraphEdge>, edge: GraphEdge): void {
  if (!edges.has(edge.id)) edges.set(edge.id, edge);
}

async function walkFiles(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) await walk(join(dir, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      const abs = join(dir, entry.name);
      const info = await stat(abs).catch(() => null);
      if (!info || info.size > MAX_FILE_SIZE) continue;
      out.push(abs);
    }
  }
  await walk(root);
  return out;
}

async function loadFiles(root: string): Promise<FileRecord[]> {
  const files = await walkFiles(root);
  const records: FileRecord[] = [];
  for (const abs of files) {
    const rel = relative(root, abs).replace(/\\/g, '/');
    const lang = detectMonacoLanguage(rel);
    if (!lang || lang === 'plaintext') continue;
    const content = await readFile(abs, 'utf8').catch(() => '');
    if (!content) continue;
    records.push({ rel, abs, language: lang, content });
  }
  return records;
}

function lineOf(content: string, index: number): number {
  return content.slice(0, index).split('\n').length;
}

function snippetAt(content: string, index: number): string {
  const lineStart = content.lastIndexOf('\n', index - 1) + 1;
  const lineEnd = content.indexOf('\n', index);
  return content.slice(lineStart, lineEnd === -1 ? content.length : lineEnd).trim().slice(0, 160);
}

function location(file: string, content: string, index: number): SourceLocation {
  return { file, line: lineOf(content, index), snippet: snippetAt(content, index) };
}

function addSymbolReferenceEdges(
  nodes: Map<string, GraphNode>,
  edges: Map<string, GraphEdge>,
  file: FileRecord,
  symbols: Array<{ name: string; index: number }>,
): void {
  for (const symbol of symbols) {
    const symbolNode = nodeId('symbol', `${file.rel}:${symbol.name}`);
    upsertNode(nodes, { id: symbolNode, kind: 'symbol', label: symbol.name, file: file.rel });
    addEdge(edges, {
      id: edgeId(nodeId('file', file.rel), symbolNode, 'symbol-reference'),
      from: nodeId('file', file.rel),
      to: symbolNode,
      kind: 'symbol-reference',
      confidence: 'explicit',
      evidence: [location(file.rel, file.content, symbol.index)],
      label: 'defines',
    });
  }
}

function extractEnvReads(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (!['typescript', 'javascript', 'python', 'go', 'rust', 'shell', 'powershell'].includes(file.language)) continue;
    for (const match of file.content.matchAll(ENV_PATTERN)) {
      const name = match.slice(1).find((g): g is string => typeof g === 'string' && g.length > 0);
      if (!name) continue;
      const envNode = nodeId('environment-variable', name);
      upsertNode(nodes, { id: envNode, kind: 'environment-variable', label: name });
      const fileNode = nodeId('file', file.rel);
      upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
      addEdge(edges, {
        id: edgeId(fileNode, envNode, 'env-read'),
        from: fileNode,
        to: envNode,
        kind: 'env-read',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, match.index ?? 0)],
        label: `reads ${name}`,
      });
    }
  }
}

function extractCompose(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (file.language !== 'yaml') continue;
    const isCompose = /docker-compose|compose\.ya?ml$/i.test(file.rel) || file.content.includes('services:');
    if (!isCompose) continue;
    let parsed: unknown;
    try {
      parsed = parseYaml(file.content);
    } catch {
      continue;
    }
    const services = (parsed as { services?: Record<string, { environment?: unknown; image?: string; build?: unknown }> })?.services;
    if (!services || typeof services !== 'object') continue;
    const fileNode = nodeId('file', file.rel);
    upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
    for (const [serviceName, service] of Object.entries(services)) {
      const serviceNode = nodeId('compose-service', `${file.rel}:${serviceName}`);
      upsertNode(nodes, {
        id: serviceNode,
        kind: 'compose-service',
        label: serviceName,
        file: file.rel,
        metadata: { image: service?.image, hasBuild: Boolean(service?.build) },
      });
      addEdge(edges, {
        id: edgeId(fileNode, serviceNode, 'config-value'),
        from: fileNode,
        to: serviceNode,
        kind: 'config-value',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, file.content.indexOf(serviceName))],
        label: 'declares service',
      });
      const env = service?.environment;
      const envEntries = Array.isArray(env)
        ? env.filter((v): v is string => typeof v === 'string')
        : env && typeof env === 'object'
          ? Object.entries(env as Record<string, unknown>).map(([k, v]) => `${k}=${String(v)}`)
          : [];
      for (const entry of envEntries) {
        const name = entry.split('=')[0]?.trim();
        if (!name || !/^[A-Z][A-Z0-9_]*$/.test(name)) continue;
        const envNode = nodeId('environment-variable', name);
        upsertNode(nodes, { id: envNode, kind: 'environment-variable', label: name });
        addEdge(edges, {
          id: edgeId(serviceNode, envNode, 'env-write'),
          from: serviceNode,
          to: envNode,
          kind: 'env-write',
          confidence: 'explicit',
          evidence: [location(file.rel, file.content, file.content.indexOf(entry))],
          label: `sets ${name}`,
        });
      }
    }
  }
}

function extractTerraform(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (file.language !== 'hcl') continue;
    const fileNode = nodeId('file', file.rel);
    upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
    for (const match of file.content.matchAll(TF_OUTPUT_PATTERN)) {
      const name = match[1];
      if (!name) continue;
      const outputNode = nodeId('terraform-output', `${file.rel}:${name}`);
      upsertNode(nodes, { id: outputNode, kind: 'terraform-output', label: name, file: file.rel });
      addEdge(edges, {
        id: edgeId(fileNode, outputNode, 'infra-output'),
        from: fileNode,
        to: outputNode,
        kind: 'infra-output',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, match.index ?? 0)],
        label: 'declares output',
      });
    }
    for (const match of file.content.matchAll(TF_VAR_PATTERN)) {
      const name = match[1];
      if (!name) continue;
      const varNode = nodeId('environment-variable', name);
      upsertNode(nodes, { id: varNode, kind: 'environment-variable', label: name });
      addEdge(edges, {
        id: edgeId(fileNode, varNode, 'config-value'),
        from: fileNode,
        to: varNode,
        kind: 'config-value',
        confidence: 'strong',
        evidence: [location(file.rel, file.content, match.index ?? 0)],
        label: 'declares variable',
      });
    }
    for (const match of file.content.matchAll(TF_RESOURCE_PATTERN)) {
      const kind = match[1];
      const name = match[2];
      if (!kind || !name) continue;
      const resourceNode = nodeId('kubernetes-resource', `${kind}.${name}`);
      upsertNode(nodes, { id: resourceNode, kind: 'kubernetes-resource', label: `${kind}.${name}`, file: file.rel });
      addEdge(edges, {
        id: edgeId(fileNode, resourceNode, 'deploy-target'),
        from: fileNode,
        to: resourceNode,
        kind: 'deploy-target',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, match.index ?? 0)],
        label: 'declares resource',
      });
    }
  }
}

function extractKubernetes(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (file.language !== 'yaml') continue;
    if (!/(^|\/)k8s|kubernetes|helm|manifests?\//i.test(file.rel) && !file.content.includes('apiVersion:')) continue;
    const fileNode = nodeId('file', file.rel);
    upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
    const kinds = [...file.content.matchAll(K8S_KIND_PATTERN)].map((m) => m[1]).filter(Boolean);
    const names = [...file.content.matchAll(K8S_NAME_PATTERN)].map((m) => m[1]).filter(Boolean);
    kinds.forEach((kind, idx) => {
      const name = names[idx] ?? `${kind}-${idx + 1}`;
      const resourceNode = nodeId('kubernetes-resource', `${file.rel}:${kind}:${name}`);
      upsertNode(nodes, { id: resourceNode, kind: 'kubernetes-resource', label: `${kind}/${name}`, file: file.rel });
      addEdge(edges, {
        id: edgeId(fileNode, resourceNode, 'deploy-target'),
        from: fileNode,
        to: resourceNode,
        kind: 'deploy-target',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, file.content.indexOf(`kind: ${kind}`))],
        label: 'declares resource',
      });
    });
    for (const match of file.content.matchAll(K8S_ENV_PATTERN)) {
      const name = match[1];
      if (!name) continue;
      const envNode = nodeId('environment-variable', name);
      upsertNode(nodes, { id: envNode, kind: 'environment-variable', label: name });
      addEdge(edges, {
        id: edgeId(fileNode, envNode, 'env-write'),
        from: fileNode,
        to: envNode,
        kind: 'env-write',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, match.index ?? 0)],
        label: `sets ${name}`,
      });
    }
  }
}

function extractQueries(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (file.language === 'sql') {
      const fileNode = nodeId('file', file.rel);
      upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
      for (const match of file.content.matchAll(SQL_TABLE_PATTERN)) {
        const table = match[1];
        if (!table) continue;
        const dbNode = nodeId('database', table);
        upsertNode(nodes, { id: dbNode, kind: 'database', label: table });
        addEdge(edges, {
          id: edgeId(fileNode, dbNode, 'runtime-signal'),
          from: fileNode,
          to: dbNode,
          kind: 'runtime-signal',
          confidence: 'explicit',
          evidence: [location(file.rel, file.content, match.index ?? 0)],
          label: `references ${table}`,
        });
      }
    }
    if (file.language === 'promql') {
      const fileNode = nodeId('file', file.rel);
      upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
      for (const match of file.content.matchAll(PROMQL_METRIC_PATTERN)) {
        const metric = match[1];
        if (!metric) continue;
        const queryNode = nodeId('query', `${file.rel}:${metric}`);
        upsertNode(nodes, { id: queryNode, kind: 'query', label: metric, file: file.rel, metadata: { language: 'promql' } });
        addEdge(edges, {
          id: edgeId(fileNode, queryNode, 'runtime-signal'),
          from: fileNode,
          to: queryNode,
          kind: 'runtime-signal',
          confidence: 'explicit',
          evidence: [location(file.rel, file.content, match.index ?? 0)],
          label: 'queries metric',
        });
      }
    }
    if (file.language === 'logql') {
      const fileNode = nodeId('file', file.rel);
      upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
      for (const match of file.content.matchAll(LOGQL_STREAM_PATTERN)) {
        const selector = match[1]?.trim();
        if (!selector) continue;
        const queryNode = nodeId('query', `${file.rel}:${selector}`);
        upsertNode(nodes, { id: queryNode, kind: 'query', label: selector, file: file.rel, metadata: { language: 'logql' } });
        addEdge(edges, {
          id: edgeId(fileNode, queryNode, 'runtime-signal'),
          from: fileNode,
          to: queryNode,
          kind: 'runtime-signal',
          confidence: 'explicit',
          evidence: [location(file.rel, file.content, match.index ?? 0)],
          label: 'queries logs',
        });
      }
    }
  }
}

const SYMBOL_PATTERNS: Array<{ language: string; pattern: RegExp; group?: number }> = [
  { language: 'typescript', pattern: /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)|(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?\(|class\s+([A-Za-z_$][A-Za-z0-9_$]*)/g },
  { language: 'javascript', pattern: /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)|class\s+([A-Za-z_$][A-Za-z0-9_$]*)/g },
  { language: 'python', pattern: /^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)|^class\s+([A-Za-z_][A-Za-z0-9_]*)/gm },
  { language: 'go', pattern: /func\s+(?:\([^)]*\)\s*)?([A-Za-z_][A-Za-z0-9_]*)|type\s+([A-Za-z_][A-Za-z0-9_]*)\s+struct/g },
  { language: 'rust', pattern: /fn\s+([A-Za-z_][A-Za-z0-9_]*)|struct\s+([A-Za-z_][A-Za-z0-9_]*)|enum\s+([A-Za-z_][A-Za-z0-9_]*)/g },
];

function extractSymbols(file: FileRecord): Array<{ name: string; index: number }> {
  const spec = SYMBOL_PATTERNS.find((s) => s.language === file.language);
  if (!spec) return [];
  const symbols: Array<{ name: string; index: number }> = [];
  const seen = new Set<string>();
  for (const match of file.content.matchAll(spec.pattern)) {
    const name = match.slice(1).find((g): g is string => typeof g === 'string' && g.length > 0);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    symbols.push({ name, index: match.index ?? 0 });
  }
  return symbols;
}

export function extractSingleFileArtifacts(file: FileRecord): {
  nodes: GraphNode[];
  edges: GraphEdge[];
} {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();

  const fileNode = nodeId('file', file.rel);
  upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
  addSymbolReferenceEdges(nodes, edges, file, extractSymbols(file));

  extractEnvReads(nodes, edges, [file]);
  extractCompose(nodes, edges, [file]);
  extractHelmValues(nodes, edges, [file]);
  extractTerraform(nodes, edges, [file]);
  extractKubernetes(nodes, edges, [file]);
  extractPrometheusAndRules(nodes, edges, [file]);
  extractDashboardQueries(nodes, edges, [file]);
  extractDockerfile(nodes, edges, [file]);
  extractQueries(nodes, edges, [file]);

  return {
    nodes: [...nodes.values()],
    edges: [...edges.values()],
  };
}

function extractHelmValues(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (file.language !== 'yaml') continue;
    if (!/(^|\/)values(\.[a-z0-9_-]+)?\.ya?ml$/i.test(file.rel)) continue;
    let parsed: unknown;
    try {
      parsed = parseYaml(file.content);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object') continue;
    const fileNode = nodeId('file', file.rel);
    upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });

    const obj = parsed as Record<string, unknown>;
    const envObj = (obj['env'] ?? obj['environment']) as Record<string, unknown> | undefined;
    if (envObj && typeof envObj === 'object' && !Array.isArray(envObj)) {
      for (const [k, v] of Object.entries(envObj)) {
        if (!/^[A-Z][A-Z0-9_]*$/.test(k)) continue;
        const envNode = nodeId('environment-variable', k);
        upsertNode(nodes, { id: envNode, kind: 'environment-variable', label: k });
        addEdge(edges, {
          id: edgeId(fileNode, envNode, 'env-write'),
          from: fileNode,
          to: envNode,
          kind: 'env-write',
          confidence: 'explicit',
          evidence: [location(file.rel, file.content, Math.max(0, file.content.indexOf(k)))],
          label: `sets ${k}=${String(v)}`,
        });
      }
    }

    const image = obj['image'] as { repository?: string; tag?: string } | undefined;
    if (image?.repository) {
      const imgLabel = image.tag ? `${image.repository}:${image.tag}` : image.repository;
      const imgNode = nodeId('container-image', imgLabel);
      upsertNode(nodes, { id: imgNode, kind: 'container-image', label: imgLabel, file: file.rel });
      addEdge(edges, {
        id: edgeId(fileNode, imgNode, 'config-value'),
        from: fileNode,
        to: imgNode,
        kind: 'config-value',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, Math.max(0, file.content.indexOf(image.repository)))],
        label: `configures image ${imgLabel}`,
      });
    }
  }
}

function extractPrometheusAndRules(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (file.language !== 'yaml') continue;
    const isProm =
      /prometheus|alert|rule/i.test(file.rel) ||
      file.content.includes('scrape_configs:') ||
      file.content.includes('groups:');
    if (!isProm) continue;
    let parsed: unknown;
    try {
      parsed = parseYaml(file.content);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object') continue;
    const fileNode = nodeId('file', file.rel);
    upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });

    const obj = parsed as {
      scrape_configs?: Array<{ job_name?: string; metrics_path?: string }>;
      groups?: Array<{ name?: string; rules?: Array<{ alert?: string; record?: string; expr?: string }> }>;
    };

    for (const job of obj.scrape_configs ?? []) {
      if (!job?.job_name) continue;
      const qNode = nodeId('query', `scrape:${job.job_name}`);
      upsertNode(nodes, {
        id: qNode,
        kind: 'query',
        label: `scrape:${job.job_name}`,
        file: file.rel,
        metadata: { jobName: job.job_name, metricsPath: job.metrics_path ?? '/metrics' },
      });
      addEdge(edges, {
        id: edgeId(fileNode, qNode, 'runtime-signal'),
        from: fileNode,
        to: qNode,
        kind: 'runtime-signal',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, Math.max(0, file.content.indexOf(job.job_name)))],
        label: `scrapes ${job.job_name}`,
      });
    }

    for (const group of obj.groups ?? []) {
      for (const rule of group?.rules ?? []) {
        if (!rule?.expr) continue;
        const ruleName = rule.alert ?? rule.record ?? rule.expr.slice(0, 40);
        const qNode = nodeId('query', `${file.rel}:${ruleName}`);
        upsertNode(nodes, {
          id: qNode,
          kind: 'query',
          label: ruleName,
          file: file.rel,
          metadata: { expr: rule.expr, language: 'promql' },
        });
        addEdge(edges, {
          id: edgeId(fileNode, qNode, 'runtime-signal'),
          from: fileNode,
          to: qNode,
          kind: 'runtime-signal',
          confidence: 'explicit',
          evidence: [location(file.rel, file.content, Math.max(0, file.content.indexOf(rule.expr)))],
          label: rule.alert ? `alerts on ${ruleName}` : `records ${ruleName}`,
        });
      }
    }
  }
}

function extractDashboardQueries(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (file.language !== 'json') continue;
    if (!/dashboard/i.test(file.rel) && !file.content.includes('"expr"')) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.content);
    } catch {
      continue;
    }
    const exprs: string[] = [];
    const collect = (v: unknown) => {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) {
        v.forEach(collect);
        return;
      }
      const rec = v as Record<string, unknown>;
      if (typeof rec['expr'] === 'string' && rec['expr'].trim()) {
        exprs.push(rec['expr'].trim());
      }
      for (const child of Object.values(rec)) collect(child);
    };
    collect(parsed);
    if (exprs.length === 0) continue;
    const fileNode = nodeId('file', file.rel);
    upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
    for (const expr of exprs.slice(0, 50)) {
      const qNode = nodeId('query', `${file.rel}:${expr.slice(0, 48)}`);
      upsertNode(nodes, { id: qNode, kind: 'query', label: expr.slice(0, 60), file: file.rel, metadata: { expr } });
      addEdge(edges, {
        id: edgeId(fileNode, qNode, 'runtime-signal'),
        from: fileNode,
        to: qNode,
        kind: 'runtime-signal',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, Math.max(0, file.content.indexOf(expr)))],
        label: 'dashboard query',
      });
    }
  }
}

function extractDockerfile(nodes: Map<string, GraphNode>, edges: Map<string, GraphEdge>, files: FileRecord[]): void {
  for (const file of files) {
    if (file.language !== 'dockerfile') continue;
    const fileNode = nodeId('file', file.rel);
    upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
    for (const match of file.content.matchAll(/^(?:ENV|ARG)\s+([A-Z][A-Z0-9_]*)/gm)) {
      const name = match[1];
      if (!name) continue;
      const envNode = nodeId('environment-variable', name);
      upsertNode(nodes, { id: envNode, kind: 'environment-variable', label: name });
      addEdge(edges, {
        id: edgeId(fileNode, envNode, 'env-write'),
        from: fileNode,
        to: envNode,
        kind: 'env-write',
        confidence: 'explicit',
        evidence: [location(file.rel, file.content, match.index ?? 0)],
        label: `defines ${name}`,
      });
    }
  }
}

export function linkCrossFileSuggestions(
  nodes: Map<string, GraphNode>,
  edges: Map<string, GraphEdge>,
  fileRecords: Array<Pick<FileRecord, 'rel'> & Partial<Pick<FileRecord, 'content'>> & { references?: CrossFileReference[] }>,
): void {
  // 1. Inferred Terraform variable -> uppercase ENV var suggestion
  const envNodes = [...nodes.values()].filter((n) => n.kind === 'environment-variable');
  const envByUpper = new Map(envNodes.map((n) => [n.label.toUpperCase(), n]));
  for (const edge of [...edges.values()]) {
    if (edge.kind === 'config-value' && edge.label === 'declares variable') {
      const varNode = nodes.get(edge.to);
      if (!varNode) continue;
      const upper = varNode.label.toUpperCase();
      const targetEnv = envByUpper.get(upper);
      if (targetEnv && targetEnv.id !== varNode.id) {
        addEdge(edges, {
          id: edgeId(varNode.id, targetEnv.id, 'config-value'),
          from: varNode.id,
          to: targetEnv.id,
          kind: 'config-value',
          confidence: 'inferred',
          inferred: true,
          evidence: edge.evidence,
          label: `may map to env ${targetEnv.label}`,
        });
      }
    }
  }

  // 2. Inferred Prometheus scrape job_name -> Compose/K8s service suggestion
  const serviceNodes = [...nodes.values()].filter(
    (n) => n.kind === 'compose-service' || n.kind === 'kubernetes-resource',
  );
  for (const qNode of nodes.values()) {
    if (qNode.kind !== 'query' || !qNode.label.startsWith('scrape:')) continue;
    const jobName = qNode.label.slice('scrape:'.length).toLowerCase();
    for (const svc of serviceNodes) {
      const svcName = svc.label.split('/').pop()?.toLowerCase() ?? svc.label.toLowerCase();
      if (svcName === jobName || svcName.includes(jobName) || jobName.includes(svcName)) {
        const edgeEvidence = [...edges.values()].find((e) => e.to === qNode.id)?.evidence ?? [];
        addEdge(edges, {
          id: edgeId(qNode.id, svc.id, 'runtime-signal'),
          from: qNode.id,
          to: svc.id,
          kind: 'runtime-signal',
          confidence: 'inferred',
          inferred: true,
          evidence: edgeEvidence,
          label: `may monitor ${svc.label}`,
        });
      }
    }
  }

  // 3. Explicit file-reference edges across files
  const byName = new Map<string, Array<Pick<FileRecord, 'rel' | 'content'>>>();
  for (const file of fileRecords) {
    const base = file.rel.split('/').pop() ?? file.rel;
    const list = byName.get(base) ?? [];
    list.push({ rel: file.rel, content: file.content ?? '' });
    byName.set(base, list);
  }
  const uniqueTargetBasenames = [...byName.entries()]
    .filter(([, targets]) => targets.length === 1)
    .map(([base]) => base);
  for (const file of fileRecords) {
    const fileNode = nodeId('file', file.rel);
    upsertNode(nodes, { id: fileNode, kind: 'file', label: file.rel, file: file.rel });
    const references = file.references ?? extractCrossFileReferences(file.rel, file.content ?? '', uniqueTargetBasenames);
    for (const reference of references) {
      const base = reference.basename;
      const targets = byName.get(base);
      if (!targets) continue;
      if (targets.length !== 1 || targets[0]!.rel === file.rel) continue;
      addEdge(edges, {
        id: edgeId(fileNode, nodeId('file', targets[0]!.rel), 'file-reference'),
        from: fileNode,
        to: nodeId('file', targets[0]!.rel),
        kind: 'file-reference',
        confidence: 'strong',
        evidence: [{ file: file.rel, line: reference.line, snippet: reference.snippet }],
        label: `references ${base}`,
      });
    }
  }
}

export async function buildDevOpsGraph(rootInput: string): Promise<DevOpsGraph> {
  const root = resolve(rootInput);
  const files = await loadFiles(root);
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();

  for (const file of files) {
    const extracted = extractSingleFileArtifacts(file);
    for (const n of extracted.nodes) upsertNode(nodes, n);
    for (const e of extracted.edges) addEdge(edges, e);
  }

  linkCrossFileSuggestions(nodes, edges, files);

  const explicitEdges = [...edges.values()].filter((e) => e.confidence === 'explicit' || e.confidence === 'strong');
  const inferredEdges = [...edges.values()].filter((e) => e.confidence === 'inferred');
  const unsupportedEdges = [...edges.values()].filter((e) => e.confidence === 'unsupported');

  return {
    root,
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    generatedAt: new Date().toISOString(),
    summary: {
      filesScanned: files.length,
      explicitEdges: explicitEdges.length,
      inferredEdges: inferredEdges.length,
      unsupportedEdges: unsupportedEdges.length,
      cacheHits: 0,
      cacheMisses: files.length,
      incremental: false,
    },
  };
}

export function graphForFile(graph: DevOpsGraph, file: string): GraphEdge[] {
  const normalized = file.replace(/\\/g, '/');
  return graph.edges.filter((edge) => edge.evidence.some((e) => e.file === normalized));
}

export { detectLanguageContribution };
