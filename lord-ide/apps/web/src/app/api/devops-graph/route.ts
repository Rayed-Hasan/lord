// LORD IDE Web — DevOps evidence graph API
// GET /api/devops-graph?root=...&file=...&impact=a,b&refresh=1 — build/refresh or query the evidence-backed graph

import { resolve } from 'path';
import {
  analyzeGraphImpact,
  getOrRefreshDevOpsGraph,
  graphForFile,
  validateWorkspaceRoot,
} from '@lord/core';

const DEFAULT_WORKSPACE_ROOT = resolve(process.cwd(), '../..');

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceRoot = validateWorkspaceRoot(searchParams.get('root'), DEFAULT_WORKSPACE_ROOT);
    const file = searchParams.get('file');
    const impact = searchParams.get('impact');
    const forceRefresh = searchParams.get('refresh') === '1';

    const graph = await getOrRefreshDevOpsGraph(workspaceRoot, { forceRefresh });
    if (impact) {
      const files = impact.split(',').map((s) => s.trim()).filter(Boolean);
      return Response.json({
        ok: true,
        graph: { summary: graph.summary, generatedAt: graph.generatedAt },
        impact: analyzeGraphImpact(graph, files),
      });
    }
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
