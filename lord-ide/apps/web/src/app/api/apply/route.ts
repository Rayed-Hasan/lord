// LORD IDE Web — Void Fast/Slow Apply API
// POST /api/apply { originalContent, llmResponse }

import { extractSearchReplaceBlocks, fastApply, slowApply } from '@lord/core';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { originalContent?: string; llmResponse?: string };
    const original = body.originalContent ?? '';
    const reply = body.llmResponse ?? '';

    const blocks = extractSearchReplaceBlocks(reply);
    if (blocks.length > 0) {
      const fast = fastApply(original, blocks);
      if (fast.failed.length === 0) {
        return Response.json({ ok: true, engine: 'fast', newContent: fast.newContent, durationMs: fast.totalDurationMs });
      }
    }

    const codeMatch = /```[a-zA-Z0-9_-]*\n([\s\S]*?)```/.exec(reply);
    const fullReplacement = codeMatch ? codeMatch[1]! : reply;
    const slow = slowApply(original, fullReplacement);
    return Response.json({ ok: true, engine: 'slow', newContent: slow.newContent, durationMs: slow.durationMs });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
