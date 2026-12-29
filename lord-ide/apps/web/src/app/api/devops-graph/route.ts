// LORD IDE Web — DevOps evidence graph API
// GET /api/devops-graph?root=...&file=... — build or query the evidence-backed graph

import { resolve } from 'path';
import { buildDevOpsGraph, graphForFile, validateWorkspaceRoot } from '@lord/core';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceRoot = validateWorkspaceRoot(searchParams.get('root'), DEFAULT_WORKSPACE_ROOT);
    const file = searchParams.get('file');

    const graph = await buildDevOpsGraph(workspaceRoot);
    if (file) {
      return Response.json({
        ok: true,
        graph: { summary: graph.summary, generatedAt: graph.generatedAt },
        edges: graphForFile(graph, file),
      });
    }
    return Response.json({ ok: true, graph });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
