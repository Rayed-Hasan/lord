// LORD IDE Web — General Language Server Protocol (LSP) API
// POST /api/lsp { action, language, filePath, content?, line?, character?, workspaceRoot? }

import { resolve } from 'path';
import { LspManager, LSP_SERVERS, resolvePathInsideRoot, validateWorkspaceRoot } from '@lord/core';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');
const lspManager = new LspManager();

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action: 'status' | 'didOpen' | 'didChange' | 'diagnostics' | 'hover' | 'completion' | 'definition';
      language: string;
      filePath?: string;
      content?: string;
      line?: number;
      character?: number;
      workspaceRoot?: string;
    };

    const root = validateWorkspaceRoot(body.workspaceRoot, DEFAULT_WORKSPACE_ROOT);

    if (body.action === 'status') {
      const spec = LSP_SERVERS[body.language];
      if (!spec) {
        return Response.json({ ok: true, available: false, reason: `No built-in LSP configured for ${body.language}` });
      }
      const client = await lspManager.getClient(body.language, root);
      return Response.json({
        ok: true,
        available: Boolean(client),
        server: spec.command,
      });
    }

    const client = await lspManager.getClient(body.language, root);
    if (!client) {
      return Response.json({
        ok: true,
        available: false,
        diagnostics: [],
      });
    }

    const filePath = body.filePath ? resolvePathInsideRoot(root, body.filePath) : '';
    if (body.action === 'didOpen') {
      client.didOpen(filePath, body.content ?? '');
      // Allow brief window for publishDiagnostics notification
      await new Promise((r) => setTimeout(r, 120));
      return Response.json({ ok: true, available: true, diagnostics: client.getDiagnostics(filePath) });
    }
    if (body.action === 'didChange') {
      client.didChange(filePath, body.content ?? '');
      await new Promise((r) => setTimeout(r, 120));
      return Response.json({ ok: true, available: true, diagnostics: client.getDiagnostics(filePath) });
    }
    if (body.action === 'diagnostics') {
      return Response.json({ ok: true, available: true, diagnostics: client.getDiagnostics(filePath) });
    }
    if (body.action === 'hover') {
      const result = await client.hover(filePath, body.line ?? 0, body.character ?? 0);
      return Response.json({ ok: true, available: true, result });
    }
    if (body.action === 'completion') {
      const result = await client.completion(filePath, body.line ?? 0, body.character ?? 0);
      return Response.json({ ok: true, available: true, result });
    }
    if (body.action === 'definition') {
      const result = await client.definition(filePath, body.line ?? 0, body.character ?? 0);
      return Response.json({ ok: true, available: true, result });
    }

    return Response.json({ ok: false, error: `Unknown LSP action: ${String(body.action)}` }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
