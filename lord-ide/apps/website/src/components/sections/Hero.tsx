'use client';

import React, { useRef } from 'react';
import { Download, ArrowRight, Sparkles, Terminal, ShieldCheck, Zap } from 'lucide-react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';

export function Hero() {
  const containerRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const mockupRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      // Intro animations
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

      tl.from('.hero-badge', {
        y: -20,
        opacity: 0,
        duration: 0.8,
      })
        .from(
          '.hero-h1',
          {
            y: 35,
            opacity: 0,
            duration: 1.1,
            stagger: 0.15,
          },
          '-=0.5'
        )
        .from(
          '.hero-desc',
          {
            y: 20,
            opacity: 0,
            duration: 0.9,
          },
          '-=0.7'
        )
        .from(
          '.hero-cta',
          {
            scale: 0.95,
            opacity: 0,
            duration: 0.7,
            stagger: 0.1,
          },
          '-=0.6'
        )
        .from(
          mockupRef.current,
          {
            y: 60,
            scale: 0.94,
            opacity: 0,
            duration: 1.2,
            ease: 'expo.out',
          },
          '-=0.5'
        );

      // Subtle float animation for mockup
      gsap.to(mockupRef.current, {
        y: '-=12',
        duration: 3.5,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
    },
    { scope: containerRef }
  );

  return (
    <section
      ref={containerRef}
      className="relative min-h-screen flex flex-col items-center justify-center overflow-hidden pt-36 pb-24 px-6"
    >
      {/* Background ambient lighting */}
      <div
        className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1000px] h-[550px] rounded-full opacity-25 blur-3xl pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse at center, rgba(200,169,126,0.3) 0%, rgba(127,176,212,0.15) 40%, transparent 75%)',
        }}
        aria-hidden="true"
      />

      {/* Grid texture */}
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.2) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 max-w-6xl mx-auto text-center w-full">
        {/* Cinematic Badge */}
        <div className="hero-badge inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-[#c8a97e]/30 bg-[#c8a97e]/10 text-[#d4b98e] text-xs font-mono uppercase tracking-wider mb-8 backdrop-blur-md">
          <Sparkles size={12} className="text-[#c8a97e]" />
          Autonomous Multi-Agent Architecture
        </div>

        {/* Guaranteed 2-line Wide Title */}
        <h1
          ref={headlineRef}
          className="hero-h1 text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight mb-8 leading-[1.08] max-w-5xl mx-auto text-white"
        >
          The Agent-Native IDE Where{' '}
          <span className="text-gradient inline-block">Intelligence Builds Systems.</span>
        </h1>

        <p className="hero-desc text-base sm:text-lg md:text-xl text-[#999] max-w-3xl mx-auto mb-12 leading-relaxed">
          Orchestrated by <strong className="text-white font-medium">Supreme Leader Rayed</strong> and a council of 9
          specialized sub-agents. GPU-accelerated buffers, sub-500ms Fast-Apply diffs, Playwright testing fortress, and
          zero-trust security sandboxes in one unified workbench.
        </p>

        {/* High-contrast CTAs */}
        <div className="hero-cta flex flex-col sm:flex-row items-center justify-center gap-4 mb-20">
          <a
            href="#download"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-[#c8a97e] text-[#0a0a0a] font-semibold text-sm hover:bg-[#ddbe92] transition-all transform hover:-translate-y-0.5 shadow-lg shadow-[#c8a97e]/20"
          >
            <Download size={16} />
            Download for Free
          </a>
          <a
            href="#demo"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl border border-[#2a2a2f] bg-[#121215]/80 text-[#d4d4d4] font-medium text-sm hover:border-[#444] hover:bg-[#1a1a20] transition-all transform hover:-translate-y-0.5 backdrop-blur-md"
          >
            Try Agent Playground
            <ArrowRight size={14} className="text-[#c8a97e]" />
          </a>
        </div>

        {/* IDE Preview Mockup */}
        <div
          ref={mockupRef}
          className="relative mx-auto max-w-5xl rounded-2xl border border-[#26262e] bg-[#0c0c0e]/95 overflow-hidden shadow-2xl shadow-black/90 backdrop-blur-xl group"
        >
          {/* Top Window Chrome */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#1c1c22] bg-[#121217]">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-[#ff5f56]" />
              <div className="w-3 h-3 rounded-full bg-[#ffbd2e]" />
              <div className="w-3 h-3 rounded-full bg-[#27c93f]" />
              <span className="ml-3 text-xs text-[#666] font-mono">LORD IDE — v2.1 (Supreme Rayed Council)</span>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono text-[#555]">
              <span className="flex items-center gap-1 text-[#4ec994]">
                <ShieldCheck size={13} /> Sandbox Active
              </span>
              <span className="flex items-center gap-1 text-[#7fb0d4]">
                <Zap size={13} /> 60 FPS GPUI
              </span>
            </div>
          </div>

          {/* IDE Body */}
          <div className="flex h-80 text-left overflow-hidden">
            {/* Activity Bar */}
            <div className="w-12 bg-[#0c0c0e] border-r border-[#1a1a20] flex flex-col items-center py-3 gap-3 text-[#555]">
              <div className="w-7 h-7 rounded-lg bg-[#c8a97e]/15 text-[#c8a97e] flex items-center justify-center text-xs font-bold">
                👑
              </div>
              <div className="w-7 h-7 rounded-lg hover:bg-[#18181f] text-[#888] flex items-center justify-center text-xs">
                <Terminal size={14} />
              </div>
            </div>

            {/* Code Editor */}
            <div className="flex-1 p-5 font-mono text-xs leading-6 bg-[#0a0a0c] overflow-hidden">
              <div className="text-[#555] mb-2">// Agent Hans: Fast-Apply AST patch applied with zero conflicts</div>
              <div>
                <span className="text-[#7fb0d4]">export async function</span>{' '}
                <span className="text-[#4ec994]">orchestrateCouncil</span>
                <span className="text-[#d4d4d4]">(intent: PipelineIntent): Promise&lt;ExecutionReport&gt; {'{'}</span>
              </div>
              <div className="pl-4">
                <span className="text-[#c8a97e]">const</span>{' '}
                <span className="text-[#d4d4d4]">verdict = await YorSecurity.</span>
                <span className="text-[#7fb0d4]">assertSandboxPolicy</span>
                <span className="text-[#d4d4d4]">(intent.commands);</span>
              </div>
              <div className="pl-4">
                <span className="text-[#c8a97e]">const</span>{' '}
                <span className="text-[#d4d4d4]">patch = await HansCrafter.</span>
                <span className="text-[#7fb0d4]">fastApply</span>
                <span className="text-[#d4d4d4]">(intent.diff);</span>
              </div>
              <div className="pl-4">
                <span className="text-[#c8a97e]">return</span>{' '}
                <span className="text-[#d4d4d4]">LeonDevOps.</span>
                <span className="text-[#7fb0d4]">verifyZeroDowntime</span>
                <span className="text-[#d4d4d4]">({'{ verdict, patch }'});</span>
              </div>
              <div>
                <span className="text-[#d4d4d4]">{'}'}</span>
              </div>
              <div className="mt-4 pt-4 border-t border-[#1a1a22] flex items-center gap-4 text-[11px] text-[#4ec994]">
                <span>✓ 5/5 Smoke tests passed</span>
                <span className="text-[#7fb0d4]">✓ Profiler: 0 memory leaks</span>
                <span className="text-[#aaa]">✓ Latency: 14ms</span>
              </div>
            </div>

            {/* Council Sidebar */}
            <div className="w-60 border-l border-[#1a1a20] bg-[#0e0e12] p-4 flex flex-col justify-between hidden md:flex">
              <div>
                <div className="text-[10px] uppercase font-mono tracking-widest text-[#666] mb-3">
                  Council Real-Time Bus
                </div>
                <div className="space-y-2 text-xs">
                  <div className="p-2 rounded bg-[#15151c] border border-[#22222d] text-[#bbb]">
                    <span className="text-[#c8a97e] font-semibold">Hans:</span> Code refactored & AST locked.
                  </div>
                  <div className="p-2 rounded bg-[#15151c] border border-[#22222d] text-[#bbb]">
                    <span className="text-[#7fb0d4] font-semibold">Yor:</span> Zero-trust security policy passed.
                  </div>
                </div>
              </div>
              <div className="text-[11px] font-mono text-[#555] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#4ec994] animate-ping" /> Council online
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
