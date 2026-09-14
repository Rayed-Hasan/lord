import React from 'react';
import { HardDrive, GitBranch, Database, Cloud, Monitor, Search, MessageSquare, Brain } from 'lucide-react';

const MCP_GROUPS = [
  {
    category: 'Filesystem & Git',
    color: '#c8a97e',
    icon: GitBranch,
    servers: ['Filesystem', 'Git', 'GitHub', 'GitLab'],
  },
  {
    category: 'Databases',
    color: '#7fb0d4',
    icon: Database,
    servers: ['PostgreSQL', 'SQLite', 'Redis', 'MongoDB'],
  },
  {
    category: 'Cloud',
    color: '#f97316',
    icon: Cloud,
    servers: ['AWS', 'Google Cloud', 'Azure', 'Vercel'],
  },
  {
    category: 'Browser',
    color: '#4ec994',
    icon: Monitor,
    servers: ['Playwright', 'Puppeteer'],
  },
  {
    category: 'Search',
    color: '#a78bfa',
    icon: Search,
    servers: ['Brave Search', 'Tavily', 'SerpAPI'],
  },
  {
    category: 'Communication',
    color: '#f97316',
    icon: MessageSquare,
    servers: ['Slack', 'Discord', 'Email'],
  },
  {
    category: 'Dev Tools',
    color: '#7fb0d4',
    icon: Brain,
    servers: ['Memory', 'Fetch', 'Sequential Thinking'],
  },
  {
    category: 'Storage',
    color: '#c8a97e',
    icon: HardDrive,
    servers: ['S3', 'GCS', 'Local FS'],
  },
];

export function MCPSection() {
  return (
    <section id="mcp" className="py-24 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="grid lg:grid-cols-2 gap-16 items-center">
          {/* Left: text */}
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#c8a97e33] bg-[#c8a97e0a] text-[#c8a97e] text-[12px] font-medium mb-6">
              Model Context Protocol
            </div>
            <h2 className="text-4xl font-bold mb-5 leading-tight">
              Connect everything.{' '}
              <span className="text-gradient">Instantly.</span>
            </h2>
            <p className="text-[#858585] text-lg leading-relaxed mb-8">
              LORD ships with the most complete MCP hub of any IDE — 17+ pre-configured servers covering databases, cloud providers, browsers, search engines, and dev tools.
              No manual setup. One-click enable.
            </p>
            <div className="space-y-3">
              {[
                'Pre-configured — works out of the box',
                'Add custom servers via JSON config',
                'Agents automatically use available tools',
                'Auth fields stored securely in local config',
              ].map((point) => (
                <div key={point} className="flex items-start gap-2 text-[13px] text-[#888]">
                  <span className="text-[#4ec994] mt-0.5 shrink-0">✓</span>
                  {point}
                </div>
              ))}
            </div>
          </div>

          {/* Right: server grid */}
          <div className="grid grid-cols-2 gap-3">
            {MCP_GROUPS.map(({ category, color, icon: Icon, servers }) => (
              <div
                key={category}
                className="rounded-xl border border-[#1a1a1a] bg-[#0d0d0d] p-4 hover:border-[#2a2a2a] transition-colors"
              >
                <div className="flex items-center gap-2 mb-3">
                  <Icon size={13} style={{ color }} strokeWidth={1.5} />
                  <span className="text-[11px] font-semibold text-[#858585] uppercase tracking-wider">{category}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {servers.map((s) => (
                    <span key={s} className="text-[10px] px-1.5 py-0.5 rounded bg-[#111] border border-[#1a1a1a] text-[#555]">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
