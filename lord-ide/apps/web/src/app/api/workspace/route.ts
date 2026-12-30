// LORD IDE Web — Workspace Search & Git Operations API
// GET  /api/workspace?action=search&q=... | gitStatus | gitDiff&file=...
// POST /api/workspace { action: 'gitStage' | 'gitUnstage' | 'gitCommit', file?, message? }

import { mkdir, readdir, readFile, stat, writeFile } from 'fs/promises';
import { join, relative, resolve } from 'path';
import { resolvePathInsideRoot, rustSearchWorkspace, validateWorkspaceRoot } from '@lord/core';
import { runCommand } from '@lord/testing';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');

function resolveWorkspaceRoot(rootParam: string | null | undefined): string {
  return validateWorkspaceRoot(rootParam, DEFAULT_WORKSPACE_ROOT);
}
const IGNORED_DIRS = new Set([
  'node_modules',
  '.next',
  '.git',
  '.turbo',
  'dist',
  'target',
  'extracted',
  'graphify-out',
  'obsidian-vault',
  'ZCode-main-extracted',
]);

interface SearchMatch {
  file: string;
  line: number;
  text: string;
}

async function searchFiles(rootDir: string, dir: string, query: string, matches: SearchMatch[], limit = 80): Promise<void> {
  if (matches.length >= limit) return;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (matches.length >= limit) break;
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await searchFiles(rootDir, full, query, matches, limit);
    } else {
      const info = await stat(full).catch(() => null);
      if (!info || info.size > 300_000) continue;
      if (/\.(png|jpg|jpeg|gif|webp|ico|zip|exe|dll|woff2?|ttf|pdf)$/i.test(entry.name)) continue;
      const content = await readFile(full, 'utf8').catch(() => '');
      const lines = content.split('\n');
      const lowerQ = query.toLowerCase();
      for (let i = 0; i < lines.length; i++) {
        if (lines[i]!.toLowerCase().includes(lowerQ)) {
          matches.push({
            file: relative(rootDir, full).replace(/\\/g, '/'),
            line: i + 1,
            text: lines[i]!.trim().slice(0, 140),
          });
          if (matches.length >= limit) break;
        }
      }
    }
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceRoot = resolveWorkspaceRoot(searchParams.get('root'));
    const action = searchParams.get('action') ?? 'gitStatus';

    if (action === 'search') {
      const q = (searchParams.get('q') ?? '').trim();
      if (!q) return Response.json({ ok: true, matches: [] });
      const rustRes = await rustSearchWorkspace(workspaceRoot, q, 80).catch(() => null);
      if (rustRes) {
        return Response.json({ ok: true, engine: rustRes.engine, matches: rustRes.matches });
      }
      const matches: SearchMatch[] = [];
      await searchFiles(workspaceRoot, workspaceRoot, q, matches);
      return Response.json({ ok: true, engine: 'node-fallback', matches });
    }

    if (action === 'gitStatus') {
      const [branchRes, statusRes, logRes] = await Promise.all([
        runCommand('git', ['branch', '--show-current'], { cwd: workspaceRoot, timeoutMs: 5000 }),
        runCommand('git', ['status', '--porcelain'], { cwd: workspaceRoot, timeoutMs: 5000 }),
        runCommand('git', ['log', '-n', '6', '--oneline'], { cwd: workspaceRoot, timeoutMs: 5000 }),
      ]);
      const changes = statusRes.stdout
        .split('\n')
        .filter((l) => l.trim().length > 0)
        .map((line) => ({
          status: line.slice(0, 2),
          file: line.slice(3).trim(),
        }));
      const commits = logRes.stdout
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      return Response.json({
        ok: true,
        branch: branchRes.stdout.trim() || 'HEAD',
        changes,
        commits,
      });
    }

    if (action === 'gitDiff') {
      const file = searchParams.get('file');
      const safeFile = file ? resolvePathInsideRoot(workspaceRoot, file) : null;
      const args = safeFile ? ['diff', '--', safeFile] : ['diff'];
      const diffRes = await runCommand('git', args, { cwd: workspaceRoot, timeoutMs: 5000 });
      return Response.json({ ok: true, diff: diffRes.stdout });
    }

    if (action === 'sessionLoad') {
      const sessionFile = resolvePathInsideRoot(workspaceRoot, '.lord/session.json');
      const raw = await readFile(sessionFile, 'utf8').catch(() => null);
      if (!raw) return Response.json({ ok: true, session: null });
      try {
        return Response.json({ ok: true, session: JSON.parse(raw) });
      } catch {
        return Response.json({ ok: true, session: null });
      }
    }

    return Response.json({ ok: false, error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action: 'gitStage' | 'gitUnstage' | 'gitCommit' | 'sessionSave';
      file?: string;
      message?: string;
      session?: unknown;
      root?: string;
    };
    const workspaceRoot = resolveWorkspaceRoot(body.root);

    if (body.action === 'sessionSave') {
      const lordDir = resolvePathInsideRoot(workspaceRoot, '.lord');
      await mkdir(lordDir, { recursive: true });
      const sessionFile = resolvePathInsideRoot(workspaceRoot, '.lord/session.json');
      await writeFile(sessionFile, JSON.stringify(body.session ?? {}, null, 2), 'utf8');
      return Response.json({ ok: true });
    }

    if (body.action === 'gitStage') {
      const safeFile = body.file ? resolvePathInsideRoot(workspaceRoot, body.file) : null;
      const args = safeFile ? ['add', '--', safeFile] : ['add', '-A'];
      const res = await runCommand('git', args, { cwd: workspaceRoot, timeoutMs: 8000 });
      return Response.json({ ok: res.exitCode === 0, stdout: res.stdout, stderr: res.stderr });
    }

    if (body.action === 'gitUnstage') {
      const safeFile = body.file ? resolvePathInsideRoot(workspaceRoot, body.file) : null;
      const args = safeFile ? ['reset', 'HEAD', '--', safeFile] : ['reset', 'HEAD'];
      const res = await runCommand('git', args, { cwd: workspaceRoot, timeoutMs: 8000 });
      return Response.json({ ok: res.exitCode === 0, stdout: res.stdout, stderr: res.stderr });
    }

    if (body.action === 'gitCommit') {
      const msg = (body.message ?? '').trim();
      if (!msg) return Response.json({ ok: false, error: 'Commit message required' }, { status: 400 });
      const res = await runCommand('git', ['commit', '-m', msg], { cwd: workspaceRoot, timeoutMs: 15000 });
      return Response.json({ ok: res.exitCode === 0, stdout: res.stdout, stderr: res.stderr });
    }

    return Response.json({ ok: false, error: `Unknown action: ${String(body.action)}` }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
