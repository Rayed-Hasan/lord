import React from 'react';
import { Layers, Code2, FlaskConical, Server, Globe } from 'lucide-react';

const AGENTS = [
  {
    type: 'Code',
    icon: Code2,
    color: '#7fb0d4',
    tagline: 'Write. Refactor. Debug.',
    description: 'Produces complete, working code in any language. Follows your project style, explains what it changed, and flags security issues it spots along the way.',
    example: '> Refactor the auth module to use JWT refresh tokens\n\n✓ Updated src/auth/jwt.ts\n✓ Updated src/middleware/auth.ts\n  Added refresh token rotation\n  Preserved all existing behavior',
  },
  {
    type: 'Architect',
    icon: Layers,
    color: '#c8a97e',
    tagline: 'Design. Plan. Scaffold.',
    description: 'Turns a feature description into a full technical spec with data models, API signatures, and an ordered implementation checklist.',
    example: '> Design a real-time notification system\n\n## Architecture\nWebSocket server + Redis pub/sub\n\n## Implementation Plan\n1. Add ws dependency\n2. Create NotificationService\n3. Wire to Redis channels\n4. Update client SDK',
  },
  {
    type: 'Test',
    icon: FlaskConical,
    color: '#4ec994',
    tagline: 'Generate. Run. Pass.',
    description: 'Writes Playwright e2e tests and Testcontainer integration tests from natural language. Includes edge cases and error paths, not just the happy path.',
    example: "> Write Playwright tests for the checkout flow\n\n✓ Generated checkout.spec.ts\n  - adds item to cart\n  - applies discount code\n  - completes payment\n  - handles failed payment",
  },
  {
    type: 'DevOps',
    icon: Server,
    color: '#f97316',
    tagline: 'Ship. Scale. Monitor.',
    description: 'Writes Dockerfiles, GitHub Actions, Kubernetes manifests, and Terraform configs. Flags security issues like exposed secrets and overly permissive IAM.',
    example: '> Create a GitHub Actions pipeline for this Node.js app\n\n✓ Generated .github/workflows/ci.yml\n  - Node 20, pnpm cache\n  - Lint, test, build\n  - Docker build & push\n  - Deploy to Railway',
  },
  {
    type: 'Research',
    icon: Globe,
    color: '#a78bfa',
    tagline: 'Search. Synthesize. Cite.',
    description: 'Searches the web for current docs, finds the right public API, and compares libraries. Always cites sources and flags potentially outdated information.',
    example: '> What\'s the best TypeScript ORM in 2025?\n\n## Drizzle ORM (recommended)\n⭐ Lightweight, type-safe, fast\nhttps://orm.drizzle.team\n\n## Prisma\nMore features, larger bundle\nhttps://prisma.io',
  },
];

export function AgentShowcase() {
  return (
    <section id="agents" className="py-24 px-6 bg-[#050505]">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-16">
          <h2 className="text-4xl font-bold mb-4">
            Five agents. <span className="text-gradient">One sidebar.</span>
          </h2>
          <p className="text-[#858585] text-lg max-w-xl mx-auto">
            Each agent is purpose-built with a system prompt tuned for its domain. Switch between them mid-session. Run them in parallel.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {AGENTS.map(({ type, icon: Icon, color, tagline, description, example }) => (
            <div
              key={type}
              className="rounded-xl border border-[#1a1a1a] bg-[#0d0d0d] overflow-hidden hover:border-[#2a2a2a] transition-colors"
            >
              {/* Card header */}
              <div
                className="flex items-center gap-3 px-5 py-4 border-b border-[#1a1a1a]"
                style={{ background: `linear-gradient(90deg, ${color}10 0%, transparent 100%)` }}
              >
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: `${color}20` }}
                >
                  <Icon size={16} style={{ color }} strokeWidth={1.5} />
                </div>
                <div>
                  <div className="text-[13px] font-semibold text-[#d4d4d4]">{type} Agent</div>
                  <div className="text-[11px]" style={{ color }}>{tagline}</div>
                </div>
              </div>

              {/* Description */}
              <div className="px-5 py-4">
                <p className="text-[13px] text-[#666] leading-relaxed mb-4">{description}</p>
              </div>

              {/* Example output */}
              <div className="mx-5 mb-5 rounded-lg bg-[#080808] border border-[#1a1a1a] p-3">
                <pre className="text-[11px] font-mono text-[#888] leading-5 whitespace-pre-wrap">{example}</pre>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
