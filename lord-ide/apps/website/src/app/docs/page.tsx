import React from 'react';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { BookOpen, Sparkles, Terminal, Shield, Cpu, Box } from 'lucide-react';

export default function DocsPage() {
  const sections = [
    {
      title: 'Getting Started',
      icon: BookOpen,
      desc: 'Quick start guide, first project launch, and IDE navigation.',
      topics: ['Installation on Windows/macOS/Linux', 'Configuring Model Providers', 'First Agent Session', 'Keybindings & Shortcuts'],
    },
    {
      title: 'Agent Council Architecture',
      icon: Sparkles,
      desc: 'Comprehensive reference for Rayed and the 9 specialized sub-agents.',
      topics: ['Ray (Terminal CLI)', 'Hans (Code Crafter)', 'Yor (Security & Zero-Trust)', 'Hachi (Testing Fortress)'],
    },
    {
      title: 'CLI & claw-code Terminal',
      icon: Terminal,
      desc: 'Autonomous shell integration and terminal workflows.',
      topics: ['lord ask commands', 'Interactive TUI mode', 'claw execution policies', 'Single Executable Application'],
    },
    {
      title: 'Security, Sandboxing & Zero-Trust',
      icon: Shield,
      desc: 'Granular command execution policies and protection models.',
      topics: ['bash-readonly mode', 'Approval gates for mutating commands', 'Custom deny patterns', 'Permission prompts'],
    },
    {
      title: 'Performance & Profiler',
      icon: Cpu,
      desc: 'Built-in CPU and memory profiling tools.',
      topics: ['Live process sampling', 'Flame-chart hotspots', 'Budget breach alerts', 'Diagnostics and crash recovery'],
    },
    {
      title: 'MCP Hub & Extensions',
      icon: Box,
      desc: 'Extending LORD IDE with custom plugins and 100+ MCP servers.',
      topics: ['Model Context Protocol hub', 'Public APIs registry (1,400+)', 'Custom Skills authoring', 'BYOA integration'],
    },
  ];

  return (
    <main className="min-h-screen bg-[#050505] text-white">
      <Navbar />
      <div className="max-w-6xl mx-auto px-6 py-20">
        <div className="mb-14">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#181818] border border-[#2a2a2a] text-xs font-mono text-[#7fb0d4] mb-3">
            <BookOpen size={13} /> Official Documentation (Phase 10.5)
          </div>
          <h1 className="text-4xl font-bold mb-4">LORD IDE Documentation</h1>
          <p className="text-[#858585] text-lg max-w-2xl">
            Everything you need to orchestrate autonomous agents, write high-performance code, and ship software with zero friction.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 mb-16">
          {sections.map((sec, i) => {
            const Icon = sec.icon;
            return (
              <div key={i} className="p-6 rounded-xl bg-[#0c0c0c] border border-[#1e1e1e] hover:border-[#333] transition-colors">
                <div className="w-10 h-10 rounded-lg bg-[#181818] flex items-center justify-center text-[#7fb0d4] mb-4">
                  <Icon size={20} />
                </div>
                <h3 className="text-lg font-semibold mb-2">{sec.title}</h3>
                <p className="text-xs text-[#777] mb-4 leading-relaxed">{sec.desc}</p>
                <ul className="space-y-1.5 text-xs text-[#aaa]">
                  {sec.topics.map((top, j) => (
                    <li key={j} className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#7fb0d4]" /> {top}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
      <Footer />
    </main>
  );
}
