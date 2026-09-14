import React from 'react';
import { Bot, Cpu, TestTube2, Globe, Zap, Key, TerminalSquare, Puzzle } from 'lucide-react';

const FEATURES = [
  {
    icon: Bot,
    color: '#c8a97e',
    title: 'Agent Sidebar',
    description:
      'Five specialized agents — Code, Architect, Test, DevOps, Research — all accessible in one panel. Switch agents mid-task, run concurrent sessions, copy responses.',
  },
  {
    icon: Cpu,
    color: '#7fb0d4',
    title: 'Massive MCP Hub',
    description:
      '17+ pre-configured MCP servers: Git, GitHub, GitLab, PostgreSQL, Redis, MongoDB, Playwright, Brave Search, Slack, AWS, and more. One-click connect.',
  },
  {
    icon: TestTube2,
    color: '#4ec994',
    title: 'Playwright Built In',
    description:
      'First-class Playwright integration with a visual trace viewer, record-and-playback, agent-assisted test generation, and cross-browser support out of the box.',
  },
  {
    icon: Globe,
    color: '#a78bfa',
    title: '1,400+ Public APIs',
    description:
      'Browse, search, and integrate public APIs without leaving the IDE. The Research Agent knows every one and can generate integration code on demand.',
  },
  {
    icon: Zap,
    color: '#f97316',
    title: 'Agent Skills',
    description:
      '8 built-in power skills: /build, /review, /ship, /spec, /simplify, /security, /document, /webperf. Run any skill with a slash command. Write your own in JSON.',
  },
  {
    icon: TerminalSquare,
    color: '#4ec994',
    title: 'claw CLI Agent',
    description:
      'Every terminal ships with the `claw` CLI agent — a Rust-powered AI assistant that lives in your shell. Works with any provider: Anthropic, OpenAI, Ollama, and more.',
  },
  {
    icon: Key,
    color: '#c8a97e',
    title: 'BYOA — Bring Your Own Agent',
    description:
      'Plug in any API key (Anthropic, OpenAI, Google, Groq, Mistral) or run a local model via Ollama. Or use our built-in free agents with no account required.',
  },
  {
    icon: Puzzle,
    color: '#7fb0d4',
    title: 'Testcontainers',
    description:
      'Real integration testing with Docker containers. Node.js and .NET modules pre-configured. Postgres, Redis, MongoDB, MySQL — spun up and torn down automatically.',
  },
];

export function Features() {
  return (
    <section id="features" className="py-24 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-16">
          <h2 className="text-4xl font-bold mb-4">
            Everything a developer needs.{' '}
            <span className="text-gradient">Already built in.</span>
          </h2>
          <p className="text-[#858585] text-lg max-w-xl mx-auto">
            No hunting for plugins. No integration tax. LORD ships with a complete, production-ready toolchain.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {FEATURES.map(({ icon: Icon, color, title, description }) => (
            <div
              key={title}
              className="group rounded-xl border border-[#1a1a1a] bg-[#0d0d0d] p-5 hover:border-[#2a2a2a] transition-colors"
            >
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center mb-4"
                style={{ backgroundColor: `${color}15` }}
              >
                <Icon size={18} style={{ color }} strokeWidth={1.5} />
              </div>
              <h3 className="text-[14px] font-semibold text-[#d4d4d4] mb-2">{title}</h3>
              <p className="text-[13px] text-[#666] leading-relaxed">{description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
