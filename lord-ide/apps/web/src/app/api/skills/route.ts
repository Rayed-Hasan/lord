// LORD IDE Web — Skills API
// GET /api/skills

import { AgentRuntime } from '@lord/agent-runtime';

const runtime = new AgentRuntime();

export async function GET() {
  const skills = runtime.getSkills().map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    tags: s.tags,
    author: s.author,
  }));
  return Response.json({ skills, count: skills.length });
}
