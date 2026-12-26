// LORD IDE Web — Real Workspace Files API
// GET /api/files?dir=... (list entries) or ?file=... (read file)
// POST /api/files { file, content } (save file)

import { readdir, readFile, stat, writeFile } from 'fs/promises';
import { basename, extname, resolve } from 'path';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');

function resolveWorkspaceRoot(rootParam: string | null | undefined): string {
  if (!rootParam || !rootParam.trim()) return DEFAULT_WORKSPACE_ROOT;
  return resolve(rootParam.trim());
}

function safeResolve(workspaceRoot: string, relOrAbs: string): string {
  const target = resolve(workspaceRoot, relOrAbs);
  if (!target.startsWith(workspaceRoot)) {
    throw new Error('Access denied outside workspace root');
  }
  return target;
}

const IGNORED = new Set(['node_modules', '.next', '.git', '.turbo', 'dist', 'target', 'extracted', 'graphify-out']);

function detectLanguage(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.ts': 'typescript',
    '.tsx': 'typescript',
    '.js': 'javascript',
    '.jsx': 'javascript',
    '.mjs': 'javascript',
    '.json': 'json',
    '.md': 'markdown',
    '.css': 'css',
    '.html': 'html',
    '.py': 'python',
    '.rs': 'rust',
    '.yml': 'yaml',
    '.yaml': 'yaml',
    '.toml': 'ini',
    '.sh': 'shell',
    '.ps1': 'powershell',
    '.sql': 'sql',
  };
  return map[ext] ?? 'plaintext';
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceRoot = resolveWorkspaceRoot(searchParams.get('root'));
    const fileParam = searchParams.get('file');
    if (fileParam !== null) {
      const full = safeResolve(workspaceRoot, fileParam);
      const info = await stat(full);
      if (info.size > 1_000_000) {
        return Response.json({ ok: false, error: 'File exceeds 1MB preview limit' }, { status: 413 });
      }
      const content = await readFile(full, 'utf8');
      return Response.json({
        ok: true,
        path: fileParam,
        language: detectLanguage(full),
        content,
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
    const body = (await request.json()) as { file?: string; content?: string; root?: string };
    if (!body.file || typeof body.content !== 'string') {
      return Response.json({ ok: false, error: 'Missing file or content' }, { status: 400 });
    }
    const workspaceRoot = resolveWorkspaceRoot(body.root);
    const full = safeResolve(workspaceRoot, body.file);
    await writeFile(full, body.content, 'utf8');
    return Response.json({ ok: true, path: body.file });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
