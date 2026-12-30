// LORD IDE Web — Debug Adapter Protocol API
// POST /api/dap { action, ... }
//   start   { command, args?, cwd?, name? }  → spawns adapter + initialize/launch
//   request { sessionId, command, arguments? } → DAP request
//   events  { sessionId } → recent events are streamed per-session via polling 'poll'
//   poll    { sessionId } → returns buffered events since `since` seq
//   stop    { sessionId }

import { NextRequest } from 'next/server';
import { readFile } from 'fs/promises';
import { join, resolve } from 'path';
import {
  validateWorkspaceRoot,
  DapClient,
  listDapLaunchPresets,
  type DapMessage,
  type DapLaunchPreset,
} from '@lord/core';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');
const sessions = new Map<string, { client: DapClient; events: DapMessage[]; name: string }>();
const MAX_EVENTS = 500;
const MAX_SESSIONS = 8;

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function bad(message: string, status = 400) {
  return Response.json({ ok: false, error: message }, { status });
}

function getSession(id: string) {
  return sessions.get(id);
}

function isSameOriginRequest(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    if (new URL(origin).origin !== new URL(req.url).origin) return false;
  } catch {
    return false;
  }
  const fetchSite = req.headers.get('sec-fetch-site');
  return fetchSite === null || fetchSite === 'same-origin';
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return bad('Same-origin request required', 403);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad('Invalid JSON body');
  }

  const action = String(body['action'] ?? '');

  try {
    switch (action) {
      case 'start': {
        const command = String(body['command'] ?? '');
        if (!command.trim()) return bad('command is required');
        if (command.length > 256) return bad('command exceeds the 256 character limit');
        if (sessions.size >= MAX_SESSIONS) return bad(`At most ${MAX_SESSIONS} debug sessions may run at once`, 429);
        const rawArgs = body['args'] ?? [];
        if (!Array.isArray(rawArgs) || rawArgs.length > 128 || rawArgs.some((arg) => typeof arg !== 'string' || arg.length > 8192)) {
          return bad('args must be at most 128 strings, each no longer than 8192 characters');
        }
        const cwd = validateWorkspaceRoot(
          typeof body['cwd'] === 'string' ? body['cwd'] : null,
          DEFAULT_WORKSPACE_ROOT,
        );
        const client = new DapClient({
          command,
          args: rawArgs as string[],
          cwd,
        });
        const sessionId = `dap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const entry = { client, events: [] as DapMessage[], name: String(body['name'] ?? command) };
        client.onEvent((message) => {
          if (entry.events.length >= MAX_EVENTS) entry.events.shift();
          entry.events.push(message);
        });
        await client.start();
        sessions.set(sessionId, entry);

        try {
          // Standard DAP handshake: initialize, then launch/attach if configured.
          const capabilities = await client.request('initialize', {
            clientID: 'lord-ide',
            clientName: 'LORD IDE',
            adapterID: entry.name,
            linesStartAt1: true,
            columnsStartAt1: true,
            pathFormat: 'path',
          });
          client.notify('initialized');

          const launchConfig = body['launch'] as Record<string, unknown> | undefined;
          const attachConfig = body['attach'] as Record<string, unknown> | undefined;
          let configResult: unknown;
          if (launchConfig) {
            configResult = await client.request('launch', { ...launchConfig, cwd });
          } else if (attachConfig) {
            configResult = await client.request('attach', { ...attachConfig, cwd });
          }
          await client.request('configurationDone').catch(() => undefined);

          return Response.json({
            ok: true,
            sessionId,
            state: client.state,
            capabilities,
            configResult: configResult ?? null,
          });
        } catch (err) {
          sessions.delete(sessionId);
          await client.stop().catch(() => undefined);
          throw err;
        }
      }

      case 'request': {
        const entry = getSession(String(body['sessionId'] ?? ''));
        if (!entry) return bad('Unknown DAP session', 404);
        const result = await entry.client.request(
          String(body['command'] ?? ''),
          body['arguments'],
        );
        return Response.json({ ok: true, result });
      }

      case 'notify': {
        const entry = getSession(String(body['sessionId'] ?? ''));
        if (!entry) return bad('Unknown DAP session', 404);
        entry.client.notify(String(body['command'] ?? ''), body['arguments']);
        return Response.json({ ok: true });
      }

      case 'poll': {
        const entry = getSession(String(body['sessionId'] ?? ''));
        if (!entry) return bad('Unknown DAP session', 404);
        const since = Number(body['since'] ?? 0);
        return Response.json({
          ok: true,
          state: entry.client.state,
          stderrTail: entry.client.getStderrTail(),
          events: entry.events.slice(since),
          total: entry.events.length,
        });
      }

      case 'stop': {
        const entry = getSession(String(body['sessionId'] ?? ''));
        if (!entry) return bad('Unknown DAP session', 404);
        await entry.client.stop();
        sessions.delete(String(body['sessionId']));
        return Response.json({ ok: true });
      }

      case 'presets': {
        const cwd = validateWorkspaceRoot(
          typeof body['cwd'] === 'string' ? body['cwd'] : null,
          DEFAULT_WORKSPACE_ROOT,
        );
        const builtIn = listDapLaunchPresets();
        const workspacePresets: Array<DapLaunchPreset & { source: string }> = [];
        for (const rel of ['.lord/launch.json', '.vscode/launch.json']) {
          const text = await readFile(join(cwd, rel), 'utf8').catch(() => null);
          if (!text) continue;
          try {
            const parsed = JSON.parse(text) as { configurations?: Array<Record<string, unknown>> };
            for (const cfg of parsed.configurations ?? []) {
              const name = String(cfg['name'] ?? 'Workspace configuration');
              const type = String(cfg['type'] ?? 'custom');
              const matched = builtIn.find((b) => b.adapterId === type || b.languageId === type);
              workspacePresets.push({
                id: `ws:${rel}:${name}`,
                name: `${name} (${rel})`,
                adapterId: matched?.adapterId ?? type,
                command: String(cfg['command'] ?? matched?.command ?? type),
                args: (cfg['adapterArgs'] as string[] | undefined) ?? matched?.args ?? [],
                request: cfg['request'] === 'attach' ? 'attach' : 'launch',
                launchConfig: cfg,
                installGuidance: matched?.installGuidance,
                source: rel,
              });
            }
          } catch {
            // ignore malformed launch.json
          }
        }
        return Response.json({
          ok: true,
          presets: [...workspacePresets, ...builtIn.map((p) => ({ ...p, source: 'built-in' }))],
        });
      }

      case 'list': {
        return Response.json({
          ok: true,
          sessions: [...sessions.entries()].map(([id, s]) => ({
            id,
            name: s.name,
            state: s.client.state,
          })),
        });
      }

      default:
        return bad(`Unknown dap action: ${action || '(missing)'}`);
    }
  } catch (err) {
    return bad(err instanceof Error ? err.message : String(err), 500);
  }
}
