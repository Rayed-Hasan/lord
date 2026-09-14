// LORD IDE — Agent Sidebar
// The central agent panel: chat, agent switching, session management, skills

'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X, Plus, ChevronDown, Send, Loader2, Sparkles, Layers,
  Code2, FlaskConical, Server, Globe, Zap, Settings, Copy, Check
} from 'lucide-react';

// ─── Types (inline for the web app layer) ─────────────────────────────────────

type AgentType = 'architect' | 'code' | 'test' | 'devops' | 'research';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  agentType: AgentType;
}

interface AgentSession {
  id: string;
  agentType: AgentType;
  label: string;
  messages: Message[];
}

const AGENT_META: Record<AgentType, {
  name: string;
  color: string;
  bgColor: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; style?: React.CSSProperties; className?: string }>;
  placeholder: string;
}> = {
  architect: {
    name: 'Architect',
    color: '#c8a97e',
    bgColor: 'rgba(200,169,126,0.08)',
    icon: Layers,
    placeholder: 'Describe a system to design, or ask for a technical plan…',
  },
  code: {
    name: 'Code',
    color: '#7fb0d4',
    bgColor: 'rgba(127,176,212,0.08)',
    icon: Code2,
    placeholder: 'Write, explain, refactor, or debug code…',
  },
  test: {
    name: 'Test',
    color: '#4ec994',
    bgColor: 'rgba(78,201,148,0.08)',
    icon: FlaskConical,
    placeholder: 'Generate tests, Playwright flows, or Testcontainer configs…',
  },
  devops: {
    name: 'DevOps',
    color: '#f97316',
    bgColor: 'rgba(249,115,22,0.08)',
    icon: Server,
    placeholder: 'Ask about Docker, CI/CD, Kubernetes, or cloud infra…',
  },
  research: {
    name: 'Research',
    color: '#a78bfa',
    bgColor: 'rgba(167,139,250,0.08)',
    icon: Globe,
    placeholder: 'Search docs, find APIs, compare libraries…',
  },
};

const BUILTIN_SKILLS = [
  { id: 'build', name: 'Build & Fix' },
  { id: 'review', name: 'Code Review' },
  { id: 'ship', name: 'Ship' },
  { id: 'spec', name: 'Write Spec' },
  { id: 'simplify', name: 'Simplify' },
  { id: 'security', name: 'Security Audit' },
  { id: 'document', name: 'Document' },
  { id: 'webperf', name: 'Web Performance' },
];

function generateId() {
  return Math.random().toString(36).slice(2);
}

// ─── Component ────────────────────────────────────────────────────────────────

interface AgentSidebarProps {
  onClose: () => void;
}

export function AgentSidebar({ onClose }: AgentSidebarProps) {
  const [sessions, setSessions] = useState<AgentSession[]>([
    { id: 'default', agentType: 'code', label: 'Code', messages: [] },
  ]);
  const [activeSessionId, setActiveSessionId] = useState('default');
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [showAgentPicker, setShowAgentPicker] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId)!;
  const meta = AGENT_META[activeSession.agentType];
  const AgentIcon = meta.icon;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession.messages, streamingContent]);

  const handleNewSession = (type: AgentType) => {
    const id = generateId();
    setSessions((prev) => [
      ...prev,
      { id, agentType: type, label: AGENT_META[type].name, messages: [] },
    ]);
    setActiveSessionId(id);
    setShowAgentPicker(false);
  };

  const closeSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeSessionId === id) {
      const remaining = sessions.filter((s) => s.id !== id);
      setActiveSessionId(remaining[remaining.length - 1]?.id ?? '');
    }
  };

  const streamFromApi = useCallback(
    async (userMessage: string, sessionId: string, skill?: string) => {
      setIsStreaming(true);
      setStreamingContent('');

      try {
        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: sessionId === 'default' ? undefined : sessionId,
            agentType: activeSession.agentType,
            message: userMessage,
            skill,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Agent API error: ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let full = '';
        let serverSessionId = sessionId;

        // Parse the SSE stream
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            const eventLine = part.split('\n').find((l) => l.startsWith('event: '));
            const dataLine = part.split('\n').find((l) => l.startsWith('data: '));
            if (!eventLine || !dataLine) continue;
            const event = eventLine.slice(7);
            const data = JSON.parse(dataLine.slice(6)) as Record<string, unknown>;

            if (event === 'session' && typeof data.sessionId === 'string') {
              serverSessionId = data.sessionId;
              setSessions((prev) =>
                prev.map((s) => (s.id === sessionId ? { ...s, id: data.sessionId as string } : s)),
              );
              setActiveSessionId(data.sessionId);
            } else if (event === 'delta' && typeof data.delta === 'string') {
              full += data.delta;
              setStreamingContent(full);
            } else if (event === 'error' && typeof data.message === 'string') {
              full += `\n\n⚠️ ${data.message}`;
              setStreamingContent(full);
            }
          }
        }

        setSessions((prev) =>
          prev.map((s) =>
            s.id === serverSessionId
              ? {
                  ...s,
                  messages: [
                    ...s.messages,
                    {
                      id: generateId(),
                      role: 'assistant' as const,
                      content: full,
                      timestamp: Date.now(),
                      agentType: s.agentType,
                    },
                  ],
                }
              : s,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId
              ? {
                  ...s,
                  messages: [
                    ...s.messages,
                    {
                      id: generateId(),
                      role: 'assistant' as const,
                      content: `⚠️ Connection error: ${msg}`,
                      timestamp: Date.now(),
                      agentType: s.agentType,
                    },
                  ],
                }
              : s,
          ),
        );
      } finally {
        setStreamingContent('');
        setIsStreaming(false);
      }
    },
    [activeSession.agentType],
  );

  const handleSend = async () => {
    if (!input.trim() || isStreaming) return;

    const text = input.trim();
    setInput('');

    // Add user message
    const userMsg: Message = {
      id: generateId(),
      role: 'user',
      content: text,
      timestamp: Date.now(),
      agentType: activeSession.agentType,
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSessionId
          ? { ...s, messages: [...s.messages, userMsg] }
          : s,
      ),
    );

    // /skill invocations route the skill id to the backend
    const skillMatch = text.match(/^\/(\w[\w-]*)\s*/);
    const skill = skillMatch ? skillMatch[1] : undefined;
    await streamFromApi(text, activeSessionId, skill);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const copyMessage = (id: string, content: string) => {
    void navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div
      className="flex flex-col w-80 bg-[#141414] border-l border-[#2d2d2d] shrink-0"
      style={{ borderTop: `2px solid ${meta.color}` }}
      aria-label="Agent Sidebar"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 h-10 border-b border-[#2d2d2d] shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles size={13} style={{ color: meta.color }} />
          <span className="text-[11px] font-semibold uppercase tracking-widest text-[#858585]">
            Agents
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            title="Settings"
            className="text-[#858585] hover:text-[#d4d4d4] p-1 transition-colors"
            aria-label="Agent settings"
          >
            <Settings size={13} />
          </button>
          <button
            onClick={onClose}
            title="Close sidebar"
            className="text-[#858585] hover:text-[#d4d4d4] p-1 transition-colors"
            aria-label="Close agent sidebar"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Session tabs */}
      <div className="flex items-center gap-1 px-2 py-1 border-b border-[#2d2d2d] overflow-x-auto shrink-0">
        {sessions.map((session) => {
          const m = AGENT_META[session.agentType];
          const Icon = m.icon;
          return (
            <button
              key={session.id}
              onClick={() => setActiveSessionId(session.id)}
              className={`flex items-center gap-1 px-2 h-6 rounded text-[11px] shrink-0 transition-colors ${
                activeSessionId === session.id
                  ? 'text-[#d4d4d4] bg-[#2a2d2e]'
                  : 'text-[#858585] hover:text-[#d4d4d4]'
              }`}
              style={activeSessionId === session.id ? { color: m.color } : undefined}
              aria-label={`Switch to ${m.name} session`}
            >
              <Icon size={10} strokeWidth={1.5} />
              {session.label}
              {sessions.length > 1 && (
                <span
                  onClick={(e) => { e.stopPropagation(); closeSession(session.id); }}
                  className="ml-0.5 text-[#858585] hover:text-[#f44747] cursor-pointer"
                  role="button"
                  aria-label={`Close ${m.name} session`}
                >
                  ×
                </span>
              )}
            </button>
          );
        })}

        {/* New session button */}
        <div className="relative ml-auto shrink-0">
          <button
            onClick={() => setShowAgentPicker((v) => !v)}
            title="New agent session"
            className="flex items-center gap-0.5 text-[#858585] hover:text-[#d4d4d4] px-1 h-6 rounded transition-colors"
            aria-label="New agent session"
            aria-expanded={showAgentPicker}
          >
            <Plus size={12} />
            <ChevronDown size={10} />
          </button>

          {showAgentPicker && (
            <div className="absolute right-0 top-7 w-44 bg-[#1e1e1e] border border-[#3d3d3d] rounded shadow-lg z-20 py-1">
              {(Object.entries(AGENT_META) as [AgentType, typeof AGENT_META[AgentType]][]).map(
                ([type, m]) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={type}
                      onClick={() => handleNewSession(type)}
                      className="flex items-center gap-2 w-full px-3 py-1.5 text-[12px] text-[#d4d4d4] hover:bg-[#2a2d2e] transition-colors"
                    >
                      <Icon size={13} strokeWidth={1.5} style={{ color: m.color }} />
                      {m.name}
                    </button>
                  );
                },
              )}
            </div>
          )}
        </div>
      </div>

      {/* Active agent badge */}
      <div
        className="flex items-center gap-2 px-3 py-2 border-b border-[#2d2d2d] shrink-0"
        style={{ backgroundColor: meta.bgColor }}
      >
        <AgentIcon size={14} strokeWidth={1.5} style={{ color: meta.color }} />
        <span className="text-[12px] font-medium" style={{ color: meta.color }}>
          {meta.name} Agent
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 min-h-0">
        {activeSession.messages.length === 0 && !isStreaming && (
          <div className="text-center pt-8">
            <AgentIcon size={28} strokeWidth={1} style={{ color: meta.color }} className="mx-auto mb-3 opacity-40" />
            <p className="text-[12px] text-[#858585] mb-4">
              Start a conversation with the {meta.name} Agent
            </p>
            {/* Quick skills */}
            <div className="flex flex-wrap gap-1.5 justify-center">
              {BUILTIN_SKILLS.slice(0, 4).map((skill) => (
                <button
                  key={skill.id}
                  onClick={() => setInput(`/${skill.id} `)}
                  className="px-2 py-1 text-[10px] rounded border border-[#3d3d3d] text-[#858585] hover:text-[#d4d4d4] hover:border-[#555] transition-colors"
                >
                  /{skill.id}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSession.messages.map((msg) => (
          <div key={msg.id} className={`flex flex-col gap-1 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`group relative max-w-[90%] rounded-lg px-3 py-2 text-[13px] leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-[#2a2d2e] text-[#d4d4d4]'
                  : 'bg-[#1a1a1a] text-[#d4d4d4] border border-[#2d2d2d]'
              }`}
            >
              <pre className="whitespace-pre-wrap font-sans break-words">{msg.content}</pre>
              {msg.role === 'assistant' && (
                <button
                  onClick={() => copyMessage(msg.id, msg.content)}
                  className="absolute top-2 right-2 text-[#858585] hover:text-[#d4d4d4] opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label="Copy response"
                >
                  {copiedId === msg.id ? <Check size={11} /> : <Copy size={11} />}
                </button>
              )}
            </div>
            <span className="text-[10px] text-[#555]">
              {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        ))}

        {/* Streaming message */}
        {isStreaming && streamingContent && (
          <div className="flex flex-col items-start gap-1">
            <div className="max-w-[90%] rounded-lg px-3 py-2 text-[13px] leading-relaxed bg-[#1a1a1a] text-[#d4d4d4] border border-[#2d2d2d]">
              <pre className="whitespace-pre-wrap font-sans break-words">{streamingContent}</pre>
              <span className="inline-block w-0.5 h-3 bg-current animate-pulse ml-0.5 align-middle" />
            </div>
          </div>
        )}

        {isStreaming && !streamingContent && (
          <div className="flex items-center gap-2 text-[#858585]">
            <Loader2 size={13} className="animate-spin" />
            <span className="text-[12px]">Thinking…</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Skills bar */}
      <div className="px-3 py-1.5 border-t border-[#2d2d2d] shrink-0">
        <button
          onClick={() => setShowSkills((v) => !v)}
          className="flex items-center gap-1 text-[10px] text-[#858585] hover:text-[#d4d4d4] transition-colors"
          aria-expanded={showSkills}
          aria-label="Toggle skills panel"
        >
          <Zap size={10} style={{ color: meta.color }} />
          Skills
          <ChevronDown
            size={9}
            className={`transition-transform ${showSkills ? 'rotate-180' : ''}`}
          />
        </button>

        {showSkills && (
          <div className="flex flex-wrap gap-1 mt-2">
            {BUILTIN_SKILLS.map((skill) => (
              <button
                key={skill.id}
                onClick={() => {
                  setInput(`/${skill.id} `);
                  setShowSkills(false);
                  inputRef.current?.focus();
                }}
                className="px-1.5 py-0.5 text-[10px] rounded border border-[#3d3d3d] text-[#858585] hover:text-[#d4d4d4] hover:border-[#555] transition-colors"
              >
                {skill.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="px-3 pb-3 pt-2 border-t border-[#2d2d2d] shrink-0">
        <div className="flex items-end gap-2 bg-[#1e1e1e] border border-[#3d3d3d] rounded-lg px-3 py-2 focus-within:border-[#555] transition-colors">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={meta.placeholder}
            rows={1}
            className="flex-1 bg-transparent text-[13px] text-[#d4d4d4] placeholder-[#555] resize-none outline-none leading-5 max-h-32 overflow-y-auto"
            aria-label="Agent message input"
            style={{ scrollbarWidth: 'thin' }}
            onInput={(e) => {
              const t = e.currentTarget;
              t.style.height = 'auto';
              t.style.height = `${Math.min(t.scrollHeight, 128)}px`;
            }}
          />
          <button
            onClick={() => void handleSend()}
            disabled={!input.trim() || isStreaming}
            aria-label="Send message"
            className="shrink-0 w-7 h-7 rounded flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            style={{ backgroundColor: input.trim() && !isStreaming ? meta.color : '#3d3d3d' }}
          >
            {isStreaming ? (
              <Loader2 size={13} className="animate-spin text-white" />
            ) : (
              <Send size={13} className="text-[#0d0d0d]" />
            )}
          </button>
        </div>
        <p className="text-[10px] text-[#444] mt-1 text-center">
          Enter to send · Shift+Enter for newline · /skill to use skills
        </p>
      </div>
    </div>
  );
}
