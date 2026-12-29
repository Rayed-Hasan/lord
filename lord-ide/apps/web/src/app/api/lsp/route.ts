// LORD IDE Web — Language Server Protocol (LSP) API
// POST /api/lsp { action, language?, filePath?, content?, line?, character?, workspaceRoot? }
// Actions: status | languages | didOpen | didChange | diagnostics | hover | completion | definition | restart

import { resolve } from 'path';
import {
  LspManager,
  resolveLspSpec,
  resolveLspSpecForFile,
  resolvePathInsideRoot,
  validateWorkspaceRoot,
  listLanguageContributions,
  detectLanguageContribution,
} from '@lord/core';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');
const lspManager = new LspManager();

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action: 'status' | 'languages' | 'didOpen' | 'didChange' | 'diagnostics' | 'hover' | 'completion' | 'definition' | 'restart';
      language?: string;
      filePath?: string;
      content?: string;
      line?: number;
      character?: number;
      workspaceRoot?: string;
    };

    const root = validateWorkspaceRoot(body.workspaceRoot, DEFAULT_WORKSPACE_ROOT);

    if (body.action === 'languages') {
      return Response.json({ ok: true, languages: listLanguageContributions() });
    }

    // Resolve the server spec: prefer file-path detection, fall back to language id.
    const spec = body.filePath
      ? resolveLspSpecForFile(body.filePath) ?? (body.language ? resolveLspSpec(body.language) : null)
      : body.language
        ? resolveLspSpec(body.language)
        : null;

    if (body.action === 'status') {
      if (!spec) {
        const lang = body.filePath ? detectLanguageContribution(body.filePath) : undefined;
        return Response.json({
          ok: true,
          available: false,
          reason: lang ? `No LSP configured for ${lang.id}` : `No LSP configured for ${body.language ?? 'unknown language'}`,
          contribution: lang ?? null,
        });
      }
      const client = await lspManager.getClient(spec.language, root);
      return Response.json({
        ok: true,
        available: Boolean(client),
        server: spec.command,
        language: spec.language,
      });
    }

    if (!spec) {
      return Response.json({
        ok: true,
        available: false,
        diagnostics: [],
        reason: `No LSP configured for ${body.language ?? body.filePath ?? 'unknown'}`,
      });
    }

    if (body.action === 'restart') {
      const client = await lspManager.restart(spec.language, root);
      return Response.json({ ok: true, available: Boolean(client), restarted: Boolean(client) });
    }

    const client = await lspManager.getClient(spec.language, root);
    if (!client) {
      return Response.json({
        ok: true,
        available: false,
        diagnostics: [],
      });
    }

    const filePath = body.filePath ? resolvePathInsideRoot(root, body.filePath) : '';
    const languageId = client.spec.language;
    if (body.action === 'didOpen') {
      client.didOpen(filePath, body.content ?? '');
      // Allow brief window for publishDiagnostics notification
      await new Promise((r) => setTimeout(r, 120));
      return Response.json({ ok: true, available: true, language: languageId, diagnostics: client.getDiagnostics(filePath) });
    }
    if (body.action === 'didChange') {
      client.didChange(filePath, body.content ?? '');
      await new Promise((r) => setTimeout(r, 120));
      return Response.json({ ok: true, available: true, language: languageId, diagnostics: client.getDiagnostics(filePath) });
    }
    if (body.action === 'diagnostics') {
      return Response.json({ ok: true, available: true, language: languageId, diagnostics: client.getDiagnostics(filePath) });
    }
    if (body.action === 'hover') {
      const result = await client.hover(filePath, body.line ?? 0, body.character ?? 0);
      return Response.json({ ok: true, available: true, language: languageId, result });
    }
    if (body.action === 'completion') {
      const result = await client.completion(filePath, body.line ?? 0, body.character ?? 0);
      return Response.json({ ok: true, available: true, language: languageId, result });
    }
    if (body.action === 'definition') {
      const result = await client.definition(filePath, body.line ?? 0, body.character ?? 0);
      return Response.json({ ok: true, available: true, language: languageId, result });
    }

    return Response.json({ ok: false, error: `Unknown LSP action: ${String(body.action)}` }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
