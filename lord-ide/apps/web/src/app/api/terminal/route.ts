// LORD IDE Web — Real OS Shell Execution API
// POST /api/terminal { command } — executes a shell command in the workspace root

import { resolve } from 'path';
import { runCommand } from '@lord/testing';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { command?: string; root?: string };
    const cmd = (body.command ?? '').trim();
    if (!cmd) {
      return Response.json({ ok: false, error: 'Empty command' }, { status: 400 });
    }

    const cwd = body.root?.trim() ? resolve(body.root.trim()) : DEFAULT_WORKSPACE_ROOT;
    const isWin = process.platform === 'win32';
    const shellBin = isWin ? 'powershell.exe' : 'sh';
    const shellArgs = isWin ? ['-NoProfile', '-Command', cmd] : ['-lc', cmd];

    const res = await runCommand(shellBin, shellArgs, {
      cwd,
      timeoutMs: 60_000,
    });

    return Response.json({
      ok: res.exitCode === 0,
      exitCode: res.exitCode,
      stdout: res.stdout,
      stderr: res.stderr,
      durationMs: res.durationMs,
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
