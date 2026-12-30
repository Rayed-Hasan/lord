// LORD IDE — Incremental DevOps graph cache (@lord/core)
// Caches per-file extractions keyed by (relPath, mtimeMs, size) in memory and
// under <root>/.lord/devops-graph.cache.json so opening or querying the graph
// only re-parses changed/new files instead of rescanning the whole repository.

import { mkdir, readFile, readdir, stat, writeFile } from 'fs/promises';
import { join, relative, resolve } from 'path';
import { detectMonacoLanguage } from '../language-intelligence/contributions.js';
import { extractSingleFileArtifacts, linkCrossFileSuggestions, type FileRecord } from './builder.js';
import type { DevOpsGraph, GraphEdge, GraphNode } from './types.js';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  'dist',
  'build',
  'target',
  'coverage',
  'vendor',
  '.lord',
]);
const MAX_FILE_SIZE = 512 * 1024;
const CACHE_VERSION = 1;

interface CachedFileEntry {
  rel: string;
  language: string;
  mtimeMs: number;
  size: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Lightweight content excerpt for cross-file reference checks without re-reading disk. */
  referencedNames?: string[];
}

interface PersistedGraphCache {
  version: number;
  root: string;
  files: Record<string, CachedFileEntry>;
}

const memoryCaches = new Map<string, PersistedGraphCache>();

async function walkFileStats(root: string): Promise<Array<{ rel: string; abs: string; language: string; mtimeMs: number; size: number }>> {
  const out: Array<{ rel: string; abs: string; language: string; mtimeMs: number; size: number }> = [];
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) await walk(join(dir, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      const abs = join(dir, entry.name);
      const rel = relative(root, abs).replace(/\\/g, '/');
      const language = detectMonacoLanguage(rel);
      if (!language || language === 'plaintext') continue;
      const info = await stat(abs).catch(() => null);
      if (!info || info.size === 0 || info.size > MAX_FILE_SIZE) continue;
      out.push({ rel, abs, language, mtimeMs: info.mtimeMs, size: info.size });
    }
  }
  await walk(root);
  return out;
}

async function loadCache(root: string): Promise<PersistedGraphCache> {
  const mem = memoryCaches.get(root);
  if (mem) return mem;
  const cachePath = join(root, '.lord', 'devops-graph.cache.json');
  try {
    const text = await readFile(cachePath, 'utf8');
    const parsed = JSON.parse(text) as PersistedGraphCache;
    if (parsed && parsed.version === CACHE_VERSION && parsed.files && typeof parsed.files === 'object') {
      memoryCaches.set(root, parsed);
      return parsed;
    }
  } catch {
    // cold cache
  }
  const empty: PersistedGraphCache = { version: CACHE_VERSION, root, files: {} };
  memoryCaches.set(root, empty);
  return empty;
}

async function saveCache(root: string, cache: PersistedGraphCache): Promise<void> {
  memoryCaches.set(root, cache);
  const dir = join(root, '.lord');
  await mkdir(dir, { recursive: true }).catch(() => {});
  await writeFile(join(dir, 'devops-graph.cache.json'), JSON.stringify(cache), 'utf8').catch(() => {});
}

export async function getOrRefreshDevOpsGraph(
  rootInput: string,
  options: { forceRefresh?: boolean } = {},
): Promise<DevOpsGraph> {
  const root = resolve(rootInput);
  const cache = options.forceRefresh
    ? { version: CACHE_VERSION, root, files: {} }
    : await loadCache(root);

  const currentStats = await walkFileStats(root);
  const seen = new Set<string>();
  let cacheHits = 0;
  let cacheMisses = 0;
  const nextFiles: Record<string, CachedFileEntry> = {};
  const changedRecords: FileRecord[] = [];

  for (const item of currentStats) {
    seen.add(item.rel);
    const cached = cache.files[item.rel];
    if (
      !options.forceRefresh &&
      cached &&
      cached.mtimeMs === item.mtimeMs &&
      cached.size === item.size &&
      cached.language === item.language
    ) {
      cacheHits += 1;
      nextFiles[item.rel] = cached;
      continue;
    }
    cacheMisses += 1;
    const content = await readFile(item.abs, 'utf8').catch(() => '');
    if (!content) continue;
    const record: FileRecord = {
      rel: item.rel,
      abs: item.abs,
      language: item.language,
      content,
      mtimeMs: item.mtimeMs,
      size: item.size,
    };
    changedRecords.push(record);
    const extracted = extractSingleFileArtifacts(record);
    nextFiles[item.rel] = {
      rel: item.rel,
      language: item.language,
      mtimeMs: item.mtimeMs,
      size: item.size,
      nodes: extracted.nodes,
      edges: extracted.edges,
    };
  }

  const nextCache: PersistedGraphCache = {
    version: CACHE_VERSION,
    root,
    files: nextFiles,
  };
  await saveCache(root, nextCache);

  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  for (const entry of Object.values(nextFiles)) {
    for (const n of entry.nodes) {
      if (!nodes.has(n.id)) nodes.set(n.id, n);
    }
    for (const e of entry.edges) {
      if (!edges.has(e.id)) edges.set(e.id, e);
    }
  }

  linkCrossFileSuggestions(
    nodes,
    edges,
    changedRecords.map((r) => ({ rel: r.rel, content: r.content })),
  );

  const allEdges = [...edges.values()];
  const explicitEdges = allEdges.filter((e) => e.confidence === 'explicit' || e.confidence === 'strong').length;
  const inferredEdges = allEdges.filter((e) => e.confidence === 'inferred').length;
  const unsupportedEdges = allEdges.filter((e) => e.confidence === 'unsupported').length;

  return {
    root,
    nodes: [...nodes.values()],
    edges: allEdges,
    generatedAt: new Date().toISOString(),
    summary: {
      filesScanned: currentStats.length,
      explicitEdges,
      inferredEdges,
      unsupportedEdges,
      cacheHits,
      cacheMisses,
      incremental: !options.forceRefresh && cacheHits > 0,
    },
  };
}

export function clearDevOpsGraphCache(rootInput?: string): void {
  if (rootInput) {
    memoryCaches.delete(resolve(rootInput));
  } else {
    memoryCaches.clear();
  }
}
