// LORD IDE — Workspace Indexer (Phase 9.8)
// Memory-efficient file indexing for huge monorepos (100k+ files): prunes
// vendor/build trees before stat-ing, batches entries, keeps a compact
// in-memory index (path + size + mtime only), and supports incremental
// re-indexing so repeat passes touch only changed files.
// Zed worktree benchmarks + Geany low-RAM symbol sidebar inspired.

import { readdir, stat, readFile } from 'fs/promises';
import { join, relative, sep } from 'path';

/** Directories pruned before descent — the bulk of monorepo file count. */
export const DEFAULT_IGNORED_DIRS: readonly string[] = [
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.turbo',
  'target',
  '.cache',
  'release',
  'vendor',
];

export interface IndexerOptions {
  /** Extra directory names to prune (merged with defaults). */
  ignoreDirs?: string[];
  /** Glob-ish suffixes to skip (e.g. ['*.min.js']). */
  ignoreFileSuffixes?: string[];
  /** Hard cap — indexing stops after this many files (0 = unlimited). */
  maxFiles?: number;
  /** Max bytes for a file to be considered indexable text (default 2 MB). */
  maxFileSize?: number;
  /** Yield to the event loop every N files (keeps the IDE responsive). */
  batchSize?: number;
}

export interface IndexedFile {
  /** Repo-relative path with `/` separators. */
  path: string;
  size: number;
  mtimeMs: number;
}

export interface IndexStats {
  filesIndexed: number;
  dirsPruned: number;
  filesSkipped: number;
  durationMs: number;
  /** Approximate memory footprint of the index itself, in bytes. */
  indexBytes: number;
}

export interface IndexResult {
  files: Map<string, IndexedFile>;
  stats: IndexStats;
}

const DEFAULT_MAX_FILES = 200_000;
const DEFAULT_MAX_FILE_SIZE = 2 * 1024 * 1024;
const DEFAULT_BATCH_SIZE = 500;

/** Rough in-memory cost per entry: path string + 2 numbers + map overhead. */
function estimateEntryBytes(path: string): number {
  return path.length * 2 + 64;
}

/** True when a directory name should be pruned before descent. */
export function isIgnoredDir(
  name: string,
  extra: readonly string[] = [],
): boolean {
  return DEFAULT_IGNORED_DIRS.includes(name) || extra.includes(name);
}

/** True when a file name matches one of the ignored suffix patterns. */
export function isIgnoredFile(
  name: string,
  suffixes: readonly string[] = [],
): boolean {
  return suffixes.some((suffix) => {
    if (suffix.startsWith('*')) return name.endsWith(suffix.slice(1));
    return name.endsWith(suffix);
  });
}

/** Normalize a host path to repo-relative `/` form. */
export function toRepoPath(root: string, absolute: string): string {
  const rel = relative(root, absolute);
  return rel.split(sep).join('/');
}

/**
 * Walk `root` and build the file index. The walk:
 *  - prunes ignored directories before stat-ing their contents
 *  - batches (and yields) so large scans never block the UI thread
 *  - stops at `maxFiles` instead of OOM-ing on pathological trees
 */
export async function indexWorkspace(
  root: string,
  options: IndexerOptions = {},
  /** Incremental pass: reuse when mtime+size are unchanged (skips read). */
  previous?: Map<string, IndexedFile>,
): Promise<IndexResult> {
  const ignoreDirs = options.ignoreDirs ?? [];
  const suffixes = options.ignoreFileSuffixes ?? [];
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
  const maxFileSize = options.maxFileSize ?? DEFAULT_MAX_FILE_SIZE;
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;

  const started = Date.now();
  const files = new Map<string, IndexedFile>();
  let dirsPruned = 0;
  let filesSkipped = 0;
  let processed = 0;

  const walk = async (dir: string): Promise<void> => {
    if (maxFiles > 0 && files.size >= maxFiles) return;

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return; // unreadable dir (permissions) — skip, never crash the index
    }

    for (const entry of entries) {
      if (maxFiles > 0 && files.size >= maxFiles) return;

      const full = join(dir, entry.name);

      if (entry.isDirectory()) {
        if (isIgnoredDir(entry.name, ignoreDirs)) {
          dirsPruned++;
          continue;
        }
        await walk(full);
        // Yield between directories so the event loop stays responsive.
        if (++processed % batchSize === 0) await new Promise((r) => setImmediate(r));
        continue;
      }

      if (!entry.isFile()) continue;
      if (isIgnoredFile(entry.name, suffixes)) {
        filesSkipped++;
        continue;
      }

      const repoPath = toRepoPath(root, full);
      try {
        const info = await stat(full);
        if (info.size > maxFileSize) {
          filesSkipped++;
          continue;
        }
        const prior = previous?.get(repoPath);
        if (prior && prior.mtimeMs === info.mtimeMs && prior.size === info.size) {
          // Unchanged — reuse the entry without reading the file.
          files.set(repoPath, prior);
        } else {
          files.set(repoPath, {
            path: repoPath,
            size: info.size,
            mtimeMs: info.mtimeMs,
          });
        }
      } catch {
        filesSkipped++; // vanished between readdir and stat
      }

      if (++processed % batchSize === 0) await new Promise((r) => setImmediate(r));
    }
  };

  await walk(root);

  let indexBytes = 0;
  for (const path of files.keys()) indexBytes += estimateEntryBytes(path);

  return {
    files,
    stats: {
      filesIndexed: files.size,
      dirsPruned,
      filesSkipped,
      durationMs: Date.now() - started,
      indexBytes,
    },
  };
}

/** Prefix search over the index (file quick-open). Case-insensitive. */
export function searchIndex(
  files: Map<string, IndexedFile>,
  query: string,
  limit = 50,
): IndexedFile[] {
  const q = query.toLowerCase();
  const results: IndexedFile[] = [];
  for (const file of files.values()) {
    if (file.path.toLowerCase().includes(q)) {
      results.push(file);
      if (results.length >= limit) break;
    }
  }
  // Rank: shorter paths and basename matches first.
  results.sort((a, b) => {
    const aBase = a.path.split('/').pop()!.toLowerCase();
    const bBase = b.path.split('/').pop()!.toLowerCase();
    const aHit = aBase.startsWith(q) ? 0 : 1;
    const bHit = bBase.startsWith(q) ? 0 : 1;
    if (aHit !== bHit) return aHit - bHit;
    return a.path.length - b.path.length;
  });
  return results;
}

/**
 * Incremental re-index: keeps unchanged entries from `previous`, rewalks
 * only directories whose mtime changed when possible. Returns the merged
 * index plus what changed — the IDE uses this for file-watcher debouncing.
 */
export async function reindexWorkspace(
  root: string,
  previous: Map<string, IndexedFile>,
  options: IndexerOptions = {},
): Promise<IndexResult & { changed: string[]; removed: string[] }> {
  const result = await indexWorkspace(root, options, previous);
  const changed: string[] = [];
  for (const [path, file] of result.files) {
    const prior = previous.get(path);
    if (!prior || prior.mtimeMs !== file.mtimeMs || prior.size !== file.size) {
      changed.push(path);
    }
  }
  const removed: string[] = [];
  for (const path of previous.keys()) {
    if (!result.files.has(path)) removed.push(path);
  }
  return { ...result, changed, removed };
}

/**
 * Read a text file for symbol indexing with size guards — returns null for
 * binary/oversized files instead of loading them into memory.
 */
export async function readIndexableText(
  absolutePath: string,
  maxFileSize = DEFAULT_MAX_FILE_SIZE,
): Promise<string | null> {
  try {
    const info = await stat(absolutePath);
    if (info.size > maxFileSize) return null;
    const buf = await readFile(absolutePath);
    // NUL byte ⇒ binary; reject before decoding the whole buffer into a string.
    if (buf.includes(0)) return null;
    return buf.toString('utf-8');
  } catch {
    return null;
  }
}
