'use client';

import React, { useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const AGENTS = [
  {
    name: 'Agent Rayed',
    badge: '👑 Supreme Leader & Grand Orchestrator',
    color: '#c8a97e',
    role: 'Decomposes complex requests into executable multi-agent DAGs and validates quality gates.',
    sample: `> Orchestrating multi-tier refactor across 4 services\n\n✓ Generated execution DAG (Arthur)\n✓ Fast-applied AST diffs in 12ms (Hans)\n✓ 100% test matrix validated with self-healing selectors (Hachi)\n✓ Zero-trust security approved without regressions (Yor)`,
    specs: ['Compiler & AST Master', 'Distributed Systems Consensus', 'Quality Gate Veto Authority'],
  },
  {
    name: 'Hans',
    badge: '🟢 Code Crafter & Fast Apply',
    color: '#4ec994',
    role: 'AST-aware semantic refactoring with sub-500ms patch applications and zero conflicts.',
    sample: `> Refactor auth module to token rotation\n\n✓ Analyzed AST in 14ms\n✓ Replaced vulnerable patterns with immutable context\n✓ Patch applied cleanly with 0 diff conflicts`,
    specs: ['Sub-500ms Patch Engine', 'IntelliJ Semantic Logic', 'Zero Merge Conflicts'],
  },
  {
    name: 'Yor',
    badge: '🟠 Security, Zero-Trust & Profiling',
    color: '#f97316',
    role: 'Enforces bash-readonly sandboxing, denies destructive commands, and profiles process bottlenecks.',
    sample: `> Security audit on incoming pull request\n\n✓ Sandbox policy: Checked against command deny lists\n✓ Memory & CPU budgets: Within limits (<250MB, <10% CPU)\n✓ Verdict: Safe for production deployment`,
    specs: ['bash-readonly Policy Engine', 'IntelliJ / NetBeans Profiler', 'Catastrophic Command Blocker'],
  },
  {
    name: 'Hachi',
    badge: '🟡 Test Fortress & Playwright',
    color: '#eab308',
    role: 'Playwright browser automation and Testcontainers integration with auto-healing selectors.',
    sample: `> Run e2e suite against checkout flow\n\n✓ Spun up ephemeral Postgres 16 container\n✓ Executed 14 Playwright specs across Chromium & WebKit\n✓ Self-healing resolved 1 changed DOM selector`,
    specs: ['Ephemeral Testcontainers', 'Auto-Healing Selectors', 'Visual Trace Viewer'],
  },
  {
    name: 'Leon',
    badge: '🔴 DevOps & Cloud Commander',
    color: '#ef4444',
    role: 'Designs CI/CD pipelines, optimizes Docker builds, and manages production deployments.',
    sample: `> Generate GitHub Actions release pipeline\n\n✓ Configured multi-platform matrix (Win, macOS, Linux)\n✓ Added SEA binary packaging & Authenticode signing\n✓ Artifact cache enabled with zero-downtime gates`,
    specs: ['Automated Release Pipelines', 'Multi-Arch Container Builds', 'Platform Code Signing'],
  },
];

export function AgentShowcase() {
  const [selectedAgent, setSelectedAgent] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.from('.agent-panel', {
        y: 40,
        opacity: 0,
        duration: 0.9,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: containerRef.current,
          start: 'top 75%',
        },
      });
    },
    { scope: containerRef }
  );

  const active = AGENTS[selectedAgent]!;

  return (
    <section ref={containerRef} id="agents" className="py-32 md:py-48 px-6 bg-[#09090b] relative">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-20">
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight mb-5 text-white">
            The Named Agent Collective.{' '}
            <span className="text-gradient">Led by Rayed.</span>
          </h2>
          <p className="text-[#888] text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
            Not generic chat bots. Highly trained, role-specialized agents executing under unified executive command.
          </p>
        </div>

        {/* Agent switcher tabs & details card */}
        <div className="agent-panel rounded-2xl border border-[#22222a] bg-[#0f0f13] overflow-hidden shadow-2xl">
          {/* Tab Selector */}
          <div className="flex border-b border-[#1c1c24] bg-[#14141a] overflow-x-auto scrollbar-none">
            {AGENTS.map((agent, i) => (
              <button
                key={agent.name}
                type="button"
                onClick={() => setSelectedAgent(i)}
                className={`px-6 py-4 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-all flex items-center gap-2 ${
                  selectedAgent === i
                    ? 'border-[#c8a97e] text-white bg-[#1a1a22]'
                    : 'border-transparent text-[#777] hover:text-[#ccc]'
                }`}
              >
                <span>{agent.name}</span>
                {selectedAgent === i && <Sparkles size={13} className="text-[#c8a97e]" />}
              </button>
            ))}
          </div>

          {/* Details Body */}
          <div className="p-8 lg:p-12 grid lg:grid-cols-12 gap-10 items-center">
            {/* Left spec info */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-block px-3 py-1 rounded-md text-xs font-mono font-medium" style={{ backgroundColor: `${active.color}15`, color: active.color }}>
                {active.badge}
              </div>
              <h3 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {active.name}
              </h3>
              <p className="text-sm sm:text-base text-[#999] leading-relaxed">
                {active.role}
              </p>

              <div className="space-y-2.5 pt-2">
                {active.specs.map((spec, j) => (
                  <div key={j} className="flex items-center gap-3 text-xs sm:text-sm text-[#ccc] font-mono">
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: active.color }} />
                    {spec}
                  </div>
                ))}
              </div>
            </div>

            {/* Right terminal execution preview */}
            <div className="lg:col-span-6">
              <div className="rounded-xl border border-[#23232c] bg-[#070709] p-5 font-mono text-xs shadow-inner">
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#1c1c24] text-[11px] text-[#555]">
                  <span>active_agent_telemetry.log</span>
                  <span className="text-[#4ec994]">STREAMING</span>
                </div>
                <pre className="text-[#aaa] leading-relaxed whitespace-pre-wrap font-mono">
                  {active.sample}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
