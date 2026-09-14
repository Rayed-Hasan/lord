// LORD IDE Web — Public APIs API
// GET /api/apis?q=weather&category=Weather

import { NextRequest } from 'next/server';
import { AgentRuntime } from '@lord/agent-runtime';

const runtime = new AgentRuntime();

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q') ?? '';
  const category = req.nextUrl.searchParams.get('category') ?? undefined;
  const results = runtime.searchPublicApis(q, category).slice(0, 50);
  return Response.json({
    results,
    total: runtime.publicApis.count,
    categories: runtime.publicApis.getCategories().slice(0, 60),
  });
}
