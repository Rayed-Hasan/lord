// LORD IDE Web — Language Server Protocol (LSP) API
// POST /api/lsp { action, language?, filePath?, content?, line?, character?, workspaceRoot? }
// Actions: status | languages | didOpen | didChange | didClose | diagnostics | hover | completion | definition | restart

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

function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    if (new URL(origin).origin !== new URL(request.url).origin) return false;
  } catch {
    return false;
  }
  const fetchSite = request.headers.get('sec-fetch-site');
  return fetchSite === null || fetchSite === 'same-origin';
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ ok: false, error: 'Same-origin request required' }, { status: 403 });
  }
  try {
    const body = (await request.json()) as {
      action:
        | 'status'
        | 'languages'
        | 'didOpen'
        | 'didChange'
        | 'didClose'
        | 'diagnostics'
        | 'hover'
        | 'completion'
        | 'definition'
        | 'restart';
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

    if (!spec) {
      const lang = body.filePath ? detectLanguageContribution(body.filePath) : undefined;
      return Response.json({
        ok: true,
        available: false,
        diagnostics: [],
        status: null,
        reason: lang ? `No LSP configured for ${lang.id}` : `No LSP configured for ${body.language ?? body.filePath ?? 'unknown'}`,
        contribution: lang ?? null,
      });
    }

    if (body.action === 'status') {
      const current = lspManager.getStatus(spec.language, root);
      const client =
        current?.state === 'idle' ? await lspManager.getClient(spec.language, root) : await lspManager.getClient(spec.language, root);
      const status = lspManager.getStatus(spec.language, root);
      return Response.json({
        ok: true,
        available: Boolean(client && client.state === 'ready'),
        server: spec.command,
        language: spec.language,
        status,
      });
    }

    if (body.action === 'restart') {
      const client = await lspManager.restart(spec.language, root);
      const status = lspManager.getStatus(spec.language, root);
      return Response.json({
        ok: true,
        available: Boolean(client && client.state === 'ready'),
        restarted: Boolean(client),
        status,
      });
    }

    const client = await lspManager.getClient(spec.language, root);
    const status = lspManager.getStatus(spec.language, root);
    if (!client) {
      return Response.json({
        ok: true,
        available: false,
        diagnostics: [],
        status,
      });
    }

    const filePath = body.filePath ? resolvePathInsideRoot(root, body.filePath) : '';
    const languageId = client.spec.language;
    if (body.action === 'didOpen') {
      client.didOpen(filePath, body.content ?? '');
      await new Promise((r) => setTimeout(r, 120));
      return Response.json({ ok: true, available: true, language: languageId, status, diagnostics: client.getDiagnostics(filePath) });
    }
    if (body.action === 'didChange') {
      client.didChange(filePath, body.content ?? '');
      await new Promise((r) => setTimeout(r, 120));
      return Response.json({ ok: true, available: true, language: languageId, status, diagnostics: client.getDiagnostics(filePath) });
    }
    if (body.action === 'didClose') {
      client.didClose(filePath);
      return Response.json({ ok: true, available: true, language: languageId, status });
    }
    if (body.action === 'diagnostics') {
      return Response.json({ ok: true, available: true, language: languageId, status, diagnostics: client.getDiagnostics(filePath) });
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
