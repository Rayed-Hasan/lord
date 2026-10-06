'use client';

import React, { useState } from 'react';
import { Send, Sparkles, Bot, Terminal } from 'lucide-react';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  agent?: string;
}

const PRESET_PROMPTS = [
  { agent: 'Hans (Code)', text: 'Refactor auth controller to support session rotation' },
  { agent: 'Yor (Security)', text: 'Audit payment endpoint for parameter injection' },
  { agent: 'Hachi (Testing)', text: 'Generate Playwright e2e test with auto-healing selectors' },
  { agent: 'Leon (DevOps)', text: 'Generate zero-downtime GitHub Actions deployment pipeline' },
];

export function InteractiveAgentDemo() {
  const [activeTab, setActiveTab] = useState<'Hans' | 'Yor' | 'Hachi' | 'Leon'>('Hans');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      agent: 'Hans (Code)',
      content: 'Ready! I can parse ASTs, generate conflict-free diffs, and implement features with sub-500ms patch latency.',
    },
  ]);
  const [isTyping, setIsTyping] = useState(false);

  const handleSend = (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text) return;

    const newMessages: Message[] = [...messages, { role: 'user', content: text }];
    setMessages(newMessages);
    setInput('');
    setIsTyping(true);

    setTimeout(() => {
      let reply = '';
      if (activeTab === 'Hans') {
        reply = `[Hans: Fast-Apply Applied]\n✓ Analyzed AST in 12ms\n✓ Replaced vulnerable patterns with immutable context\n✓ Patch tested clean with 0 regression diffs`;
      } else if (activeTab === 'Yor') {
        reply = `[Yor: Zero-Trust Security Gate]\n✓ Sandbox policy: Checked against bash-readonly & command deny lists\n✓ Memory & CPU budgets: Within safety threshold (<250MB, <10% CPU)\n✓ Verdict: Safe for production deployment`;
      } else if (activeTab === 'Hachi') {
        reply = `[Hachi: Test Fortress]\n✓ Generated 4 containerized test fixtures\n✓ Verified resilience with self-healing selector fallbacks\n✓ 100% assertions green`;
      } else {
        reply = `[Leon: DevOps Commander]\n✓ Docker multi-stage build manifest optimized\n✓ CI/CD runner configured with artifact caching & auto-signing\n✓ Ready to trigger release pipeline`;
      }

      setMessages([...newMessages, { role: 'assistant', agent: `${activeTab} Agent`, content: reply }]);
      setIsTyping(false);
    }, 450);
  };

  return (
    <section id="demo" className="py-20 px-6 bg-[#080808] border-y border-[#1a1a1a]">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1e1e1e] border border-[#2a2a2a] text-xs font-mono text-[#7fb0d4] mb-3">
            <Sparkles size={13} /> Interactive Agent Playground (Phase 10.1)
          </div>
          <h2 className="text-3xl md:text-4xl font-bold mb-3">
            Experience the Agent Council Live
          </h2>
          <p className="text-[#888] max-w-xl mx-auto text-sm md:text-base">
            Select an elite sub-agent persona and test real-time code transformations, security scans, or DevOps workflows.
          </p>
        </div>

        <div className="rounded-xl border border-[#222] bg-[#0d0d0d] shadow-2xl overflow-hidden">
          {/* Agent Selector Bar */}
          <div className="flex border-b border-[#1e1e1e] bg-[#121212] overflow-x-auto">
            {(['Hans', 'Yor', 'Hachi', 'Leon'] as const).map((agent) => (
              <button
                key={agent}
                type="button"
                onClick={() => setActiveTab(agent)}
                className={`px-5 py-3 text-xs md:text-sm font-medium border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
                  activeTab === agent
                    ? 'border-[#7fb0d4] text-white bg-[#181818]'
                    : 'border-transparent text-[#777] hover:text-[#ccc]'
                }`}
              >
                <Bot size={15} /> {agent}
              </button>
            ))}
          </div>

          {/* Chat Window */}
          <div className="p-6 h-72 overflow-y-auto space-y-4 font-mono text-xs md:text-sm">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`p-3.5 rounded-lg max-w-xl leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#1b2b3b] text-[#93c5fd] border border-[#254668]'
                      : 'bg-[#141414] text-[#e0e0e0] border border-[#262626]'
                  }`}
                >
                  {m.agent && (
                    <div className="text-[11px] font-semibold text-[#858585] mb-1 flex items-center gap-1">
                      <Terminal size={12} /> {m.agent}
                    </div>
                  )}
                  {m.content}
                </div>
              </div>
            ))}
            {isTyping && (
              <div className="text-[#666] text-xs flex items-center gap-2">
                <span className="animate-pulse">Thinking & executing...</span>
              </div>
            )}
          </div>

          {/* Quick presets */}
          <div className="px-6 py-2 bg-[#101010] border-t border-[#1a1a1a] flex gap-2 overflow-x-auto text-xs">
            <span className="text-[#666] self-center whitespace-nowrap">Try:</span>
            {PRESET_PROMPTS.map((p, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleSend(p.text)}
                className="px-2.5 py-1 rounded bg-[#181818] hover:bg-[#222] text-[#aaa] border border-[#262626] whitespace-nowrap"
              >
                {p.text}
              </button>
            ))}
          </div>

          {/* Input field */}
          <div className="p-4 bg-[#141414] border-t border-[#1e1e1e] flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder={`Ask ${activeTab} to build, audit, test, or deploy...`}
              className="flex-1 bg-[#090909] border border-[#262626] rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#7fb0d4]"
            />
            <button
              type="button"
              onClick={() => handleSend()}
              className="px-5 py-2.5 bg-[#7fb0d4] text-black font-semibold rounded-lg hover:bg-[#99c8ec] transition-colors flex items-center gap-2 text-sm"
            >
              <Send size={15} /> Send
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
