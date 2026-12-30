// LORD IDE Web — Lifecycle Runs API
// GET  /api/lifecycle?root=&view=tools|runs|run&runId= — inspect catalog/runs
// POST /api/lifecycle { root?, action, ... } — drive the lifecycle surface

import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { NextRequest } from 'next/server';
import { LifecyclePolicyError, ToolInputValidationError, type ApprovalProof } from '@lord/lifecycle';
import { getLifecycleService } from '@/lib/lifecycle';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const HUMAN_SESSION_COOKIE = 'lord_human_session';
const HUMAN_SESSION_SECRET = randomBytes(32);

function signHumanSession(nonce: string): string {
  const sig = createHmac('sha256', HUMAN_SESSION_SECRET).update(nonce, 'utf8').digest('hex');
  return `${nonce}.${sig}`;
}

function hasValidHumanSession(req: NextRequest): boolean {
  const raw = req.cookies.get(HUMAN_SESSION_COOKIE)?.value;
  if (!raw) return false;
  const parts = raw.split('.');
  if (parts.length !== 2) return false;
  const [nonce, sig] = parts;
  if (!nonce || !sig) return false;
  const expected = createHmac('sha256', HUMAN_SESSION_SECRET).update(nonce, 'utf8').digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function bad(message: string, status = 400) {
  return Response.json({ ok: false, error: message }, { status });
}

export async function GET(req: NextRequest) {
  try {
    const requestedRoot = req.nextUrl.searchParams.get('root') ?? undefined;
    const view = req.nextUrl.searchParams.get('view') ?? 'runs';
    const runId = req.nextUrl.searchParams.get('runId') ?? undefined;
    const { service, root } = getLifecycleService(requestedRoot);

    if (view === 'tools') {
      return Response.json({ ok: true, tools: service.listTools() });
    }
    if (view === 'run') {
      if (!runId) return bad('runId is required for view=run');
      const run = await service.getRun(runId);
      return Response.json({ ok: true, run });
    }
    if (view === 'artifact') {
      const artifactName = req.nextUrl.searchParams.get('artifact');
      if (!runId || !artifactName) return bad('runId and artifact are required for view=artifact');
      const run = await service.getRun(runId);
      const ref = run.artifacts.find((a) => a.name === artifactName || a.id.endsWith(`:${artifactName}`));
      if (!ref) return bad('Artifact not found', 404);
      const content = await readFile(join(root, ref.path), 'utf8').catch(() => null);
      if (content === null) return bad('Artifact file missing', 404);
      return Response.json({ ok: true, artifact: ref, content: content.slice(0, 500_000) });
    }
    const runs = await service.listRuns();
    return Response.json({ ok: true, runs });
  } catch (err) {
    return bad(err instanceof Error ? err.message : String(err), 500);
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad('Invalid JSON body');
  }

  const root = typeof body['root'] === 'string' ? body['root'] : undefined;
  const action = String(body['action'] ?? '');
  const str = (key: string) => (body[key] !== undefined ? String(body[key]) : undefined);
  const rec = (key: string) => body[key] as Record<string, unknown> | undefined;

  try {
    const { service } = getLifecycleService(root);

    switch (action) {
      case 'beginHumanSession': {
        const fetchSite = req.headers.get('sec-fetch-site');
        if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
          return bad('Cross-site human session request rejected', 403);
        }
        const nonce = randomBytes(16).toString('hex');
        const token = signHumanSession(nonce);
        const res = Response.json({ ok: true });
        res.headers.set(
          'Set-Cookie',
          `${HUMAN_SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict`,
        );
        return res;
      }
      case 'create': {
        const run = await service.createRun({
          goal: String(body['goal'] ?? ''),
          title: str('title'),
          actor: str('actor'),
          runType: body['runType'] as never,
        });
        return Response.json({ ok: true, run });
      }
      case 'captureChange': {
        const run = await service.captureChange(String(body['runId'] ?? ''), {
          summary: str('summary'),
          notes: body['notes'] as string[] | undefined,
          includeDiff: body['includeDiff'] as boolean | undefined,
        });
        return Response.json({ ok: true, run });
      }
      case 'recommend': {
        const files = Array.isArray(body['files']) ? (body['files'] as string[]) : undefined;
        const analysis = await service.recommendChecks(String(body['runId'] ?? ''), files);
        return Response.json({ ok: true, analysis });
      }
      case 'runCheck': {
        const check = await service.runCheck(String(body['runId'] ?? ''), {
          name: str('name'),
          kind: body['kind'] as never,
          toolId: String(body['toolId'] ?? ''),
          input: rec('input'),
          timeoutMs: body['timeoutMs'] as number | undefined,
          actor: str('actor') ?? 'developer',
          unattended: body['unattended'] as boolean | undefined,
          localWriteApproved: body['localWriteApproved'] as boolean | undefined,
        });
        return Response.json({ ok: true, check });
      }
      case 'call': {
        const result = await service.executeToolDirect(String(body['toolId'] ?? ''), rec('input') ?? {}, {
          actor: str('actor') ?? 'developer',
          unattended: body['unattended'] as boolean | undefined,
          localWriteApproved: body['localWriteApproved'] as boolean | undefined,
        });
        return Response.json({ ok: true, ...result });
      }
      case 'requestApproval': {
        const approval = await service.requestApproval(String(body['runId'] ?? ''), {
          environment: String(body['environment'] ?? ''),
          summary: String(body['summary'] ?? ''),
          toolId: String(body['toolId'] ?? ''),
          input: rec('input'),
          blastRadius: str('blastRadius'),
          rollback: str('rollback'),
          expiresInMs: body['expiresInMs'] as number | undefined,
        });
        return Response.json({ ok: true, approval });
      }
      case 'decideApproval': {
        const runId = String(body['runId'] ?? '');
        const approvalId = String(body['approvalId'] ?? '');
        const decision = body['decision'] === 'approved' ? 'approved' : 'denied';
        const approver = String(body['approver'] ?? '');
        let proof = body['proof'] as ApprovalProof | undefined;
        if (!proof && hasValidHumanSession(req) && approver.trim()) {
          proof = await service.createApprovalProof(runId, approvalId, decision, approver);
        }
        const approval = await service.decideApproval(runId, approvalId, {
          decision,
          approver,
          proof,
          note: str('note'),
        });
        return Response.json({ ok: true, approval });
      }
      case 'executeAction': {
        const action = await service.executeApprovedAction(
          String(body['runId'] ?? ''),
          String(body['approvalId'] ?? ''),
          { actor: str('actor') },
        );
        return Response.json({ ok: true, action });
      }
      case 'addProof': {
        const proof = await service.addProof(String(body['runId'] ?? ''), {
          kind: (body['kind'] as never) ?? 'health',
          environment: String(body['environment'] ?? ''),
          toolId: String(body['toolId'] ?? ''),
          input: rec('input'),
          target: str('target'),
          summary: str('summary'),
        });
        return Response.json({ ok: true, proof });
      }
      case 'complete': {
        const run = await service.completeRun(String(body['runId'] ?? ''), str('summary'));
        return Response.json({ ok: true, run });
      }
      case 'cancel': {
        const run = await service.cancelRun(String(body['runId'] ?? ''));
        return Response.json({ ok: true, run });
      }
      default:
        return bad(`Unknown lifecycle action: ${action || '(missing)'}`);
    }
  } catch (err) {
    if (err instanceof LifecyclePolicyError) {
      return bad(err.message, 403);
    }
    if (err instanceof ToolInputValidationError) {
      return bad(err.message, 400);
    }
    return bad(err instanceof Error ? err.message : String(err), 500);
  }
}
