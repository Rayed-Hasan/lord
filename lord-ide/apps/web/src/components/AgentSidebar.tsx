// LORD IDE — Agent Sidebar
// The central agent panel: chat, agent switching, session management, skills

'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X, Plus, ChevronDown, Send, Loader2, Sparkles, Layers,
  Code2, FlaskConical, Server, Globe, Zap, Settings, Copy, Check, Paperclip
} from 'lucide-react';
import { AGENT_PALETTE, PALETTE_INK } from '@lord/ui';
import type { IdeSettings } from './SettingsModal';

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

// Agent identity colors come from the fixed nine-color palette in @lord/ui —
// never raw hex here, and never theme tokens (identity must not shift with the theme).
const agentTint = (color: string): string => `${color}14`; // ~8% alpha fill

const AGENT_META: Record<AgentType, {
  name: string;
  color: string;
  bgColor: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; style?: React.CSSProperties; className?: string }>;
  placeholder: string;
}> = {
  architect: {
    name: 'Architect',
    color: AGENT_PALETTE[0],
    bgColor: agentTint(AGENT_PALETTE[0]),
    icon: Layers,
    placeholder: 'Describe a system to design, or ask for a technical plan…',
  },
  code: {
    name: 'Code',
    color: AGENT_PALETTE[1],
    bgColor: agentTint(AGENT_PALETTE[1]),
    icon: Code2,
    placeholder: 'Write, explain, refactor, or debug code…',
  },
  test: {
    name: 'Test',
    color: AGENT_PALETTE[2],
    bgColor: agentTint(AGENT_PALETTE[2]),
    icon: FlaskConical,
    placeholder: 'Generate tests, Playwright flows, or Testcontainer configs…',
  },
  devops: {
    name: 'DevOps',
    color: AGENT_PALETTE[4],
    bgColor: agentTint(AGENT_PALETTE[4]),
    icon: Server,
    placeholder: 'Ask about Docker, CI/CD, Kubernetes, or cloud infra…',
  },
  research: {
    name: 'Research',
    color: AGENT_PALETTE[3],
    bgColor: agentTint(AGENT_PALETTE[3]),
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

interface ProposedEditItem {
  id: string;
  path: string;
  originalContent: string;
  proposedContent: string;
  engine: 'fast' | 'slow';
  applied: boolean;
}

interface AgentSidebarProps {
  onClose: () => void;
  onOpenSettings?: () => void;
  settings?: IdeSettings;
  workspaceRoot?: string;
  activeFilePath?: string;
  initialPrompt?: string;
  onFileApplied?: (filePath: string, content: string) => void;
}

export function AgentSidebar({
  onClose,
  onOpenSettings,
  settings,
  workspaceRoot,
  activeFilePath,
  initialPrompt,
  onFileApplied,
}: AgentSidebarProps) {
  const [sessions, setSessions] = useState<AgentSession[]>([
    { id: 'default', agentType: 'code', label: 'Code', messages: [] },
  ]);
  const [activeSessionId, setActiveSessionId] = useState('default');
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [showAgentPicker, setShowAgentPicker] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  const [attachActiveFile, setAttachActiveFile] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [proposedEdits, setProposedEdits] = useState<ProposedEditItem[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId)!;
  const meta = AGENT_META[activeSession.agentType];
  const AgentIcon = meta.icon;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession.messages, streamingContent]);

  useEffect(() => {
    if (!initialPrompt) return;
    setInput(initialPrompt);
    inputRef.current?.focus();
  }, [initialPrompt]);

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
        const providerConfig = settings
          ? {
              provider: settings.provider,
              model:
                settings.provider === 'lord-free'
                  ? 'lord-v1'
                  : settings.provider === 'ollama'
                    ? 'llama3.2'
                    : settings.provider === 'anthropic'
                      ? 'claude-3-7-sonnet-latest'
                      : settings.provider === 'openai'
                        ? 'gpt-4o'
                        : settings.provider === 'google'
                          ? 'gemini-2.5-flash'
                          : 'llama-3.3-70b-versatile',
              ...(settings.apiKey ? { apiKey: settings.apiKey } : {}),
              ...(settings.provider === 'ollama' && settings.ollamaUrl ? { baseUrl: settings.ollamaUrl } : {}),
            }
          : undefined;

        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: sessionId === 'default' ? undefined : sessionId,
            agentType: activeSession.agentType,
            message: userMessage,
            skill,
            ...(providerConfig ? { providerConfig } : {}),
            ...(workspaceRoot ? { workspaceRoot } : {}),
            ...(attachActiveFile && activeFilePath
              ? { activeFilePath, contextFiles: [activeFilePath] }
              : {}),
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
            } else if (event === 'proposed_edits' && Array.isArray(data.edits)) {
              const incoming = data.edits as ProposedEditItem[];
              setProposedEdits((prev) => [...prev, ...incoming]);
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
    [activeSession.agentType, activeFilePath, attachActiveFile, settings, workspaceRoot],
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
      className="flex flex-col w-full h-full bg-sidebar border-l border-border shrink-0"
      style={{ borderTop: `2px solid ${meta.color}` }}
      aria-label="Agent Sidebar"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 h-10 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles size={13} style={{ color: meta.color }} />
          <span className="text-ui-xs font-medium text-foreground-subtle">
            Agents
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onOpenSettings}
            title="Agent & BYOA Settings"
            className="text-foreground-subtle hover:text-foreground p-1 transition-colors"
            aria-label="Agent settings"
          >
            <Settings size={13} />
          </button>
          <button
            onClick={onClose}
            title="Close sidebar"
            className="text-foreground-subtle hover:text-foreground p-1 transition-colors"
            aria-label="Close agent sidebar"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Session tabs */}
      <div className="flex items-center gap-1 px-2 py-1 border-b border-border overflow-x-auto shrink-0">
        {sessions.map((session) => {
          const m = AGENT_META[session.agentType];
          const Icon = m.icon;
          return (
            <button
              key={session.id}
              onClick={() => setActiveSessionId(session.id)}
              className={`flex items-center gap-1 px-2 h-6 rounded-md text-ui-xs shrink-0 transition-colors ${
                activeSessionId === session.id
                  ? 'text-foreground bg-selected'
                  : 'text-foreground-subtle hover:text-foreground'
              }`}
              style={activeSessionId === session.id ? { color: m.color } : undefined}
              aria-label={`Switch to ${m.name} session`}
            >
              <Icon size={10} strokeWidth={1.5} />
              {session.label}
              {sessions.length > 1 && (
                <span
                  onClick={(e) => { e.stopPropagation(); closeSession(session.id); }}
                  className="ml-0.5 text-foreground-subtle hover:text-destructive cursor-pointer"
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
            className="flex items-center gap-0.5 text-foreground-subtle hover:text-foreground px-1 h-6 rounded-md transition-colors"
            aria-label="New agent session"
            aria-expanded={showAgentPicker}
          >
            <Plus size={12} />
            <ChevronDown size={10} />
          </button>

          {showAgentPicker && (
            <div className="absolute right-0 top-7 w-44 bg-menu border border-popover-border rounded-lg shadow-md z-20 py-1">
              {(Object.entries(AGENT_META) as [AgentType, typeof AGENT_META[AgentType]][]).map(
                ([type, m]) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={type}
                      onClick={() => handleNewSession(type)}
                      className="flex items-center gap-2 w-full px-3 py-1.5 text-ui-sm text-foreground hover:bg-surface-hover transition-colors"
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
        className="flex items-center gap-2 px-3 py-2 border-b border-border shrink-0"
        style={{ backgroundColor: meta.bgColor }}
      >
        <AgentIcon size={14} strokeWidth={1.5} style={{ color: meta.color }} />
        <span className="text-ui-sm font-medium" style={{ color: meta.color }}>
          {meta.name} Agent
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 min-h-0">
        {activeSession.messages.length === 0 && !isStreaming && (
          <div className="text-center pt-8">
            <AgentIcon size={28} strokeWidth={1} style={{ color: meta.color }} className="mx-auto mb-3 opacity-40" />
            <p className="text-ui-sm text-foreground-subtle mb-4">
              Start a conversation with the {meta.name} Agent
            </p>
            {/* Quick skills */}
            <div className="flex flex-wrap gap-1.5 justify-center">
              {BUILTIN_SKILLS.slice(0, 4).map((skill) => (
                <button
                  key={skill.id}
                  onClick={() => setInput(`/${skill.id} `)}
                  className="px-2 py-1 text-ui-xs rounded-md border border-border-hover text-foreground-subtle hover:text-foreground hover:border-border-hover transition-colors"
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
              className={`group relative max-w-[90%] rounded-lg px-3 py-2 text-ui-base leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-secondary text-foreground'
                  : 'bg-card text-foreground border border-border'
              }`}
            >
              <pre className="whitespace-pre-wrap font-sans break-words">{msg.content}</pre>
              {msg.role === 'assistant' && (
                <button
                  onClick={() => copyMessage(msg.id, msg.content)}
                  className="absolute top-2 right-2 text-foreground-subtle hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label="Copy response"
                >
                  {copiedId === msg.id ? <Check size={11} /> : <Copy size={11} />}
                </button>
              )}
            </div>
            <span className="text-ui-xs text-foreground-subtlest">
              {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        ))}

        {/* Streaming message */}
        {isStreaming && streamingContent && (
          <div className="flex flex-col items-start gap-1">
            <div className="max-w-[90%] rounded-lg px-3 py-2 text-ui-base leading-relaxed bg-card text-foreground border border-border">
              <pre className="whitespace-pre-wrap font-sans break-words">{streamingContent}</pre>
              <span className="inline-block w-0.5 h-3 bg-current animate-pulse ml-0.5 align-middle" />
            </div>
          </div>
        )}

        {isStreaming && !streamingContent && (
          <div className="flex items-center gap-2 text-foreground-subtle">
            <Loader2 size={13} className="animate-spin" />
            <span className="text-ui-sm">Thinking…</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Proposed Edits Review & Apply Strip */}
      {proposedEdits.length > 0 && (
        <div className="px-3 py-2 border-t border-border bg-card flex flex-col gap-2 max-h-48 overflow-y-auto shrink-0">
          <span className="text-ui-xs font-medium text-foreground">
            Proposed Edits ({proposedEdits.filter((e) => !e.applied).length} pending)
          </span>
          {proposedEdits.map((edit) => (
            <div key={edit.id} className="border border-border rounded p-2 bg-background text-ui-xs flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-foreground truncate">{edit.path}</span>
                <span className="text-foreground-subtle font-mono text-ui-2xs bg-tag px-1 rounded">{edit.engine}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {!edit.applied ? (
                  <button
                    onClick={async () => {
                      const res = await fetch('/api/files', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          file: edit.path,
                          content: edit.proposedContent,
                          ...(workspaceRoot ? { root: workspaceRoot } : {}),
                        }),
                      });
                      const data = (await res.json()) as { ok?: boolean };
                      if (data.ok) {
                        setProposedEdits((prev) =>
                          prev.map((p) => (p.id === edit.id ? { ...p, applied: true } : p)),
                        );
                        onFileApplied?.(edit.path, edit.proposedContent);
                      }
                    }}
                    className="px-2 py-0.5 rounded bg-success text-success-foreground font-medium"
                  >
                    Apply to Workspace
                  </button>
                ) : (
                  <span className="text-success font-medium">Applied</span>
                )}
                <button
                  onClick={() => setProposedEdits((prev) => prev.filter((p) => p.id !== edit.id))}
                  className="px-2 py-0.5 rounded bg-surface border border-border text-foreground-subtle hover:text-foreground"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Skills & @file Context bar */}
      <div className="px-3 py-1.5 border-t border-border shrink-0">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => setShowSkills((v) => !v)}
            className="flex items-center gap-1 text-ui-xs text-foreground-subtle hover:text-foreground transition-colors"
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
          {activeFilePath && (
            <button
              onClick={() => setAttachActiveFile((v) => !v)}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] border transition-colors truncate max-w-[160px] ${
                attachActiveFile
                  ? 'bg-brand/15 border-brand text-brand'
                  : 'bg-surface border-border text-foreground-subtle'
              }`}
              title="Attach active file as @file context"
            >
              <Paperclip size={10} className="shrink-0" />
              <span className="truncate">@{activeFilePath.split('/').pop()}</span>
            </button>
          )}
        </div>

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
                className="px-1.5 py-0.5 text-ui-xs rounded-md border border-border-hover text-foreground-subtle hover:text-foreground hover:border-border-hover transition-colors"
              >
                {skill.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="px-3 pb-3 pt-2 border-t border-border shrink-0">
        <div className="flex items-end gap-2 bg-input border border-input-border rounded-2xl px-3 py-2 focus-within:border-input-border-hover transition-colors">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={meta.placeholder}
            data-testid="agent-message-input"
            rows={1}
            className="flex-1 bg-transparent text-ui-base text-foreground placeholder-foreground-subtlest resize-none outline-none leading-5 max-h-32 overflow-y-auto"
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
            data-testid="agent-send"
            aria-label="Send message"
            className="shrink-0 w-7 h-7 rounded-md flex items-center justify-center transition-colors bg-secondary disabled:opacity-30 disabled:cursor-not-allowed"
            style={input.trim() && !isStreaming ? { backgroundColor: meta.color } : undefined}
          >
            {isStreaming ? (
              <Loader2 size={13} className="animate-spin text-foreground" />
            ) : (
              <Send size={13} style={{ color: PALETTE_INK }} />
            )}
          </button>
        </div>
        <p className="text-ui-xs text-foreground-subtlest mt-1 text-center">
          Enter to send · Shift+Enter for newline · /skill to use skills
        </p>
      </div>
    </div>
  );
}
