import React from 'react';
import { Download, ArrowRight, Star } from 'lucide-react';

export function Hero() {
  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden pt-16">
      {/* Background grid */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage:
            'linear-gradient(#c8a97e 1px, transparent 1px), linear-gradient(90deg, #c8a97e 1px, transparent 1px)',
          backgroundSize: '60px 60px',
        }}
        aria-hidden="true"
      />

      {/* Radial glow */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[600px] rounded-full opacity-10"
        style={{ background: 'radial-gradient(ellipse, #c8a97e 0%, transparent 70%)' }}
        aria-hidden="true"
      />

      <div className="relative z-10 max-w-5xl mx-auto px-6 text-center">
        {/* Badge */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#c8a97e33] bg-[#c8a97e0a] text-[#c8a97e] text-[12px] font-medium mb-8">
          <Star size={11} className="fill-current" />
          Open source · Free to use · No account required
        </div>

        {/* Headline */}
        <h1 className="text-5xl sm:text-6xl md:text-7xl font-bold tracking-tight mb-6 leading-[1.1]">
          The IDE where{' '}
          <span className="text-gradient">agents do the work.</span>
        </h1>

        <p className="text-lg sm:text-xl text-[#858585] max-w-2xl mx-auto mb-10 leading-relaxed">
          LORD IDE is an agent-first coding environment. Built-in AI agents, a massive MCP hub, Playwright web testing,
          Testcontainers, 1,400+ public APIs, and a free CLI agent — all out of the box.
          Bring your own AI key or use ours for free.
        </p>

        {/* CTAs */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-16">
          <a
            href="#download"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#c8a97e] text-[#0a0a0a] font-semibold text-[15px] hover:bg-[#d4b98e] transition-colors glow-accent"
          >
            <Download size={16} />
            Download Free
          </a>
          <a
            href="https://github.com/lordide/lord-ide"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-[#2a2a2a] text-[#d4d4d4] font-medium text-[15px] hover:border-[#3a3a3a] hover:bg-[#111] transition-colors"
          >
            View on GitHub
            <ArrowRight size={14} />
          </a>
        </div>

        {/* IDE preview mockup */}
        <div className="relative mx-auto max-w-4xl rounded-xl border border-[#1f1f1f] bg-[#0d0d0d] overflow-hidden shadow-2xl shadow-black/60">
          {/* Window chrome */}
          <div className="flex items-center gap-1.5 px-4 py-3 border-b border-[#1a1a1a] bg-[#111]">
            <div className="w-3 h-3 rounded-full bg-[#f44747] opacity-70" />
            <div className="w-3 h-3 rounded-full bg-[#f59e0b] opacity-70" />
            <div className="w-3 h-3 rounded-full bg-[#4ec994] opacity-70" />
            <span className="ml-3 text-[11px] text-[#444] font-mono">LORD IDE — my-project</span>
          </div>

          {/* IDE content preview */}
          <div className="flex h-72 overflow-hidden">
            {/* Activity bar */}
            <div className="w-10 bg-[#0d0d0d] border-r border-[#1a1a1a] flex flex-col items-center py-2 gap-2">
              {['■', '◎', '⊕', '⊞'].map((icon, i) => (
                <div key={i} className={`w-5 h-5 flex items-center justify-center text-[10px] ${i === 0 ? 'text-[#c8a97e]' : 'text-[#333]'}`}>
                  {icon}
                </div>
              ))}
            </div>

            {/* File explorer */}
            <div className="w-36 border-r border-[#1a1a1a] bg-[#0d0d0d] py-2 px-2 text-[10px] font-mono text-[#444]">
              <div className="text-[9px] text-[#333] mb-2 uppercase tracking-widest">Explorer</div>
              {['src/', '  agents/', '  components/', 'package.json', 'README.md'].map((f, i) => (
                <div key={i} className={`py-0.5 ${f.startsWith('  ') ? 'pl-3' : ''} ${i === 3 ? 'text-[#c8a97e]' : ''}`}>{f}</div>
              ))}
            </div>

            {/* Editor */}
            <div className="flex-1 py-3 px-4 font-mono text-[11px] leading-5 bg-[#0d0d0d] overflow-hidden">
              <div className="text-[#555] mb-1">// LORD IDE — Code Agent output</div>
              <div><span className="text-[#7fb0d4]">export async function</span> <span className="text-[#4ec994]">createAgent</span><span className="text-[#d4d4d4]">(type: AgentType) {'{'}</span></div>
              <div className="pl-4"><span className="text-[#c8a97e]">const</span> <span className="text-[#d4d4d4]">provider = await</span> <span className="text-[#4ec994]">getDefaultProvider</span><span className="text-[#d4d4d4]">();</span></div>
              <div className="pl-4"><span className="text-[#c8a97e]">return</span> <span className="text-[#d4d4d4]">new</span> <span className="text-[#7fb0d4]">AgentRuntime</span><span className="text-[#d4d4d4]">({'{ type, provider }'});</span></div>
              <div><span className="text-[#d4d4d4]">{'}'}</span></div>
              <div className="mt-3 text-[#555]">// 3 tests passed · 0 issues</div>
            </div>

            {/* Agent sidebar */}
            <div className="w-48 border-l border-[#1a1a1a] bg-[#0a0a0a] flex flex-col">
              <div className="px-3 py-2 border-b border-[#1a1a1a] text-[9px] text-[#444] uppercase tracking-widest flex items-center gap-1">
                <span className="text-[#c8a97e]">●</span> Code Agent
              </div>
              <div className="flex-1 px-3 py-2 text-[10px] leading-4 text-[#555] space-y-2">
                <div className="bg-[#111] rounded p-1.5 text-[#666]">Write tests for the auth module</div>
                <div className="bg-[#c8a97e0a] border border-[#c8a97e22] rounded p-1.5 text-[#888]">
                  Here are the tests for your auth module...
                  <span className="inline-block w-0.5 h-2.5 bg-[#c8a97e] animate-pulse ml-0.5 align-middle" />
                </div>
              </div>
              <div className="px-3 py-2 border-t border-[#1a1a1a]">
                <div className="bg-[#111] border border-[#1f1f1f] rounded px-2 py-1 text-[10px] text-[#333]">Ask anything…</div>
              </div>
            </div>
          </div>
        </div>

        <p className="mt-4 text-[12px] text-[#444]">
          Available for Windows · macOS · Linux · Free forever
        </p>
      </div>
    </section>
  );
}
