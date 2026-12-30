// LORD IDE Web — Real Workspace Files API
// GET /api/files?dir=... (list entries) or ?file=... (read file)
// POST /api/files { file, content } (save file)

import { readdir, readFile, stat, writeFile } from 'fs/promises';
import { basename, resolve } from 'path';
import { detectMonacoLanguage, resolvePathInsideRoot, validateWorkspaceRoot } from '@lord/core';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');

function resolveWorkspaceRoot(rootParam: string | null | undefined): string {
  return validateWorkspaceRoot(rootParam, DEFAULT_WORKSPACE_ROOT);
}

function safeResolve(workspaceRoot: string, relOrAbs: string): string {
  return resolvePathInsideRoot(workspaceRoot, relOrAbs);
}

const IGNORED = new Set(['node_modules', '.next', '.git', '.turbo', 'dist', 'target', 'extracted', 'graphify-out']);

function detectLanguage(filePath: string): string {
  return detectMonacoLanguage(filePath);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceRoot = resolveWorkspaceRoot(searchParams.get('root'));
    const fileParam = searchParams.get('file');
    if (fileParam !== null) {
      const full = safeResolve(workspaceRoot, fileParam);
      const info = await stat(full);
      if (searchParams.get('stat') === '1') {
        return Response.json({
          ok: true,
          path: fileParam,
          mtimeMs: info.mtimeMs,
          size: info.size,
        });
      }
      if (info.size > 1_000_000) {
        return Response.json({ ok: false, error: 'File exceeds 1MB preview limit' }, { status: 413 });
      }
      const content = await readFile(full, 'utf8');
      return Response.json({
        ok: true,
        path: fileParam,
        language: detectLanguage(full),
        content,
        mtimeMs: info.mtimeMs,
        size: info.size,
      });
    }

    const dirParam = searchParams.get('dir') ?? '.';
    const fullDir = safeResolve(workspaceRoot, dirParam);
    const entries = await readdir(fullDir, { withFileTypes: true });
    const items = entries
      .filter((e) => !IGNORED.has(e.name))
      .map((e) => ({
        name: e.name,
        path: dirParam === '.' ? e.name : `${dirParam}/${e.name}`,
        type: e.isDirectory() ? 'folder' : 'file',
      }))
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    return Response.json({ ok: true, rootName: basename(workspaceRoot) || 'workspace', rootPath: workspaceRoot, dir: dirParam, items });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      file?: string;
      content?: string;
      root?: string;
      expectedMtimeMs?: number;
      force?: boolean;
    };
    if (!body.file || typeof body.content !== 'string') {
      return Response.json({ ok: false, error: 'Missing file or content' }, { status: 400 });
    }
    const workspaceRoot = resolveWorkspaceRoot(body.root);
    const full = safeResolve(workspaceRoot, body.file);
    if (!body.force && typeof body.expectedMtimeMs === 'number') {
      const current = await stat(full).catch(() => null);
      if (current && Math.abs(current.mtimeMs - body.expectedMtimeMs) > 1) {
        const diskContent = await readFile(full, 'utf8').catch(() => '');
        return Response.json(
          {
            ok: false,
            conflict: true,
            error: `File "${body.file}" was modified externally since you opened it.`,
            currentMtimeMs: current.mtimeMs,
            diskContent,
          },
          { status: 409 },
        );
      }
    }
    await writeFile(full, body.content, 'utf8');
    const updated = await stat(full);
    return Response.json({ ok: true, path: body.file, mtimeMs: updated.mtimeMs, size: updated.size });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
