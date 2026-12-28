// LORD IDE — Native Zed-Inspired Rust Speed Engine Bridge (@lord/core)
// Invokes the compiled `lord-zed-core` Rust binary when present for sub-millisecond
// workspace search, line diffing, and chunked rope file slicing.

import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface RustSearchMatch {
  file: string;
  line: number;
  text: string;
}

export interface RustRopeSlice {
  ok: boolean;
  engine?: string;
  totalLines: number;
  totalBytes: number;
  lines: string[];
}

export interface RustDiffHunk {
  type: 'equal' | 'add' | 'remove';
  line: string;
}

/** Locate the compiled `lord-zed-core` binary across dev and packaged desktop paths. */
export function resolveZedCoreBinary(workspaceRoot = process.cwd()): string | null {
  const binName = process.platform === 'win32' ? 'lord-zed-core.exe' : 'lord-zed-core';
  const candidates = [
    join(workspaceRoot, 'lord-ide', 'native', 'lord-zed-core', 'target', 'release', binName),
    join(workspaceRoot, 'native', 'lord-zed-core', 'target', 'release', binName),
    join(workspaceRoot, 'apps', 'desktop', 'resources', 'bin', binName),
    join(workspaceRoot, 'lord-ide', 'apps', 'desktop', 'resources', 'bin', binName),
    resolve(process.cwd(), '../../lord-ide/native/lord-zed-core/target/release', binName),
    resolve(process.cwd(), 'native/lord-zed-core/target/release', binName),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

/** Run workspace-wide text search using the compiled Rust `lord-zed-core` engine. */
export async function rustSearchWorkspace(
  rootDir: string,
  query: string,
  limit = 80,
  binPath?: string | null,
): Promise<{ engine: string; matches: RustSearchMatch[] } | null> {
  const bin = binPath ?? resolveZedCoreBinary(rootDir);
  if (!bin) return null;
  const { stdout } = await execFileAsync(bin, ['search', rootDir, query, String(limit)], {
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  });
  const parsed = JSON.parse(stdout) as { ok: boolean; engine?: string; matches?: RustSearchMatch[] };
  if (!parsed.ok) return null;
  return { engine: parsed.engine ?? 'rust-zed-core', matches: parsed.matches ?? [] };
}

/** Read a line window of a file using the Rust chunked rope reader. */
export async function rustRopeSlice(
  filePath: string,
  startLine = 0,
  endLine = 200,
  binPath?: string | null,
): Promise<RustRopeSlice | null> {
  const bin = binPath ?? resolveZedCoreBinary();
  if (!bin) return null;
  const { stdout } = await execFileAsync(bin, ['rope', filePath, String(startLine), String(endLine)], {
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  });
  const parsed = JSON.parse(stdout) as RustRopeSlice;
  return parsed.ok ? parsed : null;
}

/** Fast workspace file index using the compiled Rust `lord-zed-core` binary. */
export async function rustIndexWorkspace(
  rootDir: string,
  limit = 5000,
  binPath?: string | null,
): Promise<{ engine: string; count: number; files: string[] } | null> {
  const bin = binPath ?? resolveZedCoreBinary(rootDir);
  if (!bin) return null;
  const { stdout } = await execFileAsync(bin, ['index', rootDir, String(limit)], {
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  const parsed = JSON.parse(stdout) as { ok: boolean; engine?: string; count?: number; files?: string[] };
  if (!parsed.ok) return null;
  return {
    engine: parsed.engine ?? 'rust-zed-core',
    count: parsed.count ?? 0,
    files: parsed.files ?? [],
  };
}

/** Extract top-level symbols from a file using the compiled Rust `lord-zed-core` binary. */
export async function rustExtractSymbols(
  filePath: string,
  binPath?: string | null,
): Promise<Array<{ kind: string; name: string; line: number }> | null> {
  const bin = binPath ?? resolveZedCoreBinary();
  if (!bin) return null;
  const { stdout } = await execFileAsync(bin, ['symbols', filePath], {
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  const parsed = JSON.parse(stdout) as { ok: boolean; symbols?: Array<{ kind: string; name: string; line: number }> };
  return parsed.ok ? (parsed.symbols ?? []) : null;
}
