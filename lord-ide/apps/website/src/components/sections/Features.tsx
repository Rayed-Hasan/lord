'use client';

import React, { useRef } from 'react';
import { Bot, Cpu, TestTube2, Globe, Shield, Terminal } from 'lucide-react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const BENTO_CARDS = [
  {
    icon: Bot,
    color: '#c8a97e',
    title: 'Supreme Council & 9 Sub-Agents',
    desc: 'Autonomous delegation led by Agent Rayed. Dedicated personas for Hans (code), Yor (zero-trust security), Hachi (testing), and Leon (DevOps).',
    colSpan: 'md:col-span-2',
    rowSpan: 'md:row-span-1',
    highlight: 'Multi-Agent DAG Compiler',
  },
  {
    icon: Shield,
    color: '#4ec994',
    title: 'Zero-Trust Command Sandbox',
    desc: 'Granular bash policies, deny lists for destructive commands, and interactive user approvals before mutating disk or cloud.',
    colSpan: 'md:col-span-1',
    rowSpan: 'md:row-span-1',
    highlight: 'bash-readonly mode',
  },
  {
    icon: Cpu,
    color: '#7fb0d4',
    title: 'Integrated CPU & Memory Profiler',
    desc: 'Live OS process sampling, flame-chart hotspot discovery in under 5 seconds, and automated budget violation alerts.',
    colSpan: 'md:col-span-1',
    rowSpan: 'md:row-span-1',
    highlight: 'IntelliJ & NetBeans grade',
  },
  {
    icon: TestTube2,
    color: '#4ec994',
    title: 'Playwright & Testcontainers Core',
    desc: 'Containerized ephemeral databases and cross-browser automation with self-healing selector resilience built right into the runtime.',
    colSpan: 'md:col-span-2',
    rowSpan: 'md:row-span-1',
    highlight: 'Zero mock compromises',
  },
  {
    icon: Terminal,
    color: '#f97316',
    title: 'Native claw-code Terminal Agent',
    desc: 'Rust-powered command line assistant running in your shell with single executable standalone packaging (SEA).',
    colSpan: 'md:col-span-1',
    rowSpan: 'md:row-span-1',
    highlight: 'Zero dependencies',
  },
  {
    icon: Globe,
    color: '#a78bfa',
    title: '1,400+ Public APIs & 17+ MCP Connectors',
    desc: 'One-click MCP connectivity for Postgres, GitHub, Slack, and cloud providers with searchable public directory indexing.',
    colSpan: 'md:col-span-2',
    rowSpan: 'md:row-span-1',
    highlight: 'Universal MCP hub',
  },
];

export function Features() {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const cards = gsap.utils.toArray('.bento-card');
      gsap.from(cards, {
        y: 40,
        opacity: 0,
        duration: 0.8,
        stagger: 0.1,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: containerRef.current,
          start: 'top 80%',
        },
      });
    },
    { scope: containerRef }
  );

  return (
    <section ref={containerRef} id="features" className="py-32 md:py-48 px-6 bg-[#070708] relative">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-20">
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight mb-5 text-white">
            Engineering Precision. <span className="text-gradient">Zero Compromise.</span>
          </h2>
          <p className="text-[#888] text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
            Every subsystem was engineered from real-world compiler, testing, and distributed systems best practices.
          </p>
        </div>

        {/* Gapless mathematically dense bento grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 grid-flow-dense gap-6">
          {BENTO_CARDS.map((card, i) => {
            const Icon = card.icon;
            return (
              <div
                key={i}
                className={`bento-card ${card.colSpan} ${card.rowSpan} rounded-2xl border border-[#1e1e24] bg-[#0d0d11]/80 p-8 hover:border-[#33333f] transition-all duration-500 group flex flex-col justify-between overflow-hidden relative backdrop-blur-sm`}
              >
                {/* Glow accent */}
                <div
                  className="absolute -right-16 -top-16 w-36 h-36 rounded-full opacity-10 group-hover:opacity-20 transition-opacity blur-2xl pointer-events-none"
                  style={{ backgroundColor: card.color }}
                />

                <div>
                  <div className="flex items-center justify-between mb-6">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center transition-transform duration-500 group-hover:scale-110"
                      style={{ backgroundColor: `${card.color}15` }}
                    >
                      <Icon size={22} style={{ color: card.color }} strokeWidth={1.75} />
                    </div>
                    <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[#16161d] border border-[#24242f] text-[#888]">
                      {card.highlight}
                    </span>
                  </div>

                  <h3 className="text-xl font-bold text-white mb-3 group-hover:text-[#f0f0f0] transition-colors">
                    {card.title}
                  </h3>
                  <p className="text-sm text-[#7e7e8c] leading-relaxed mb-6">{card.desc}</p>
                </div>

                <div className="pt-4 border-t border-[#181820] flex items-center justify-between text-xs font-mono text-[#555] group-hover:text-[#999] transition-colors">
                  <span>Engineered for Production</span>
                  <span className="group-hover:translate-x-1 transition-transform">→</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
