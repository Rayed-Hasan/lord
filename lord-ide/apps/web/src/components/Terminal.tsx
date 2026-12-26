// LORD IDE — Integrated Terminal with claw CLI agent

'use client';

import React, { useRef, useEffect, useState } from 'react';
import { X, Maximize2, Plus } from 'lucide-react';

import type { EditorDiagnostic } from './EditorArea';

interface TerminalProps {
  onClose: () => void;
  workspaceRoot?: string;
  problems?: EditorDiagnostic[];
}

interface TerminalLine {
  type: 'input' | 'output' | 'agent' | 'error';
  content: string;
}

const WELCOME_LINES: TerminalLine[] = [
  { type: 'output', content: 'LORD IDE Terminal — claw CLI Agent enabled' },
  { type: 'output', content: 'Type `claw` to start an AI-powered terminal session.' },
  { type: 'output', content: 'Example: claw "explain this codebase"' },
  { type: 'output', content: '' },
];

export function Terminal({ onClose, workspaceRoot, problems = [] }: TerminalProps) {
  const [lines, setLines] = useState<TerminalLine[]>(WELCOME_LINES);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const runAgent = async (prompt: string) => {
    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentType: 'code', message: prompt }),
      });
      if (!res.ok || !res.body) throw new Error(`status ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let full = '';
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
          if (event === 'delta') {
            const data = JSON.parse(dataLine.slice(6)) as { delta?: string };
            if (data.delta) {
              full += data.delta;
              setLines((prev) => {
                const next = [...prev];
                const last = next[next.length - 1];
                if (last?.type === 'agent') last.content = full;
                else next.push({ type: 'agent', content: full });
                return next;
              });
            }
          }
        }
      }
    } catch (err) {
      setLines((prev) => [
        ...prev,
        {
          type: 'error',
          content: `[claw] Agent backend unreachable: ${err instanceof Error ? err.message : err}`,
        },
      ]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const command = input.trim();
    const newLines: TerminalLine[] = [
      ...lines,
      { type: 'input' as const, content: `$ ${command}` },
    ];
    setLines(newLines);

    if (command === 'clear' || command === 'cls') {
      setLines([]);
      setInput('');
      return;
    }
    if (command.startsWith('claw ')) {
      const prompt = command.slice(5).trim();
      setInput('');
      setLines([...newLines, { type: 'agent' as const, content: '[claw] …' }]);
      void runAgent(prompt);
      return;
    }
    if (command === 'help') {
      setLines([
        ...newLines,
        { type: 'output' as const, content: 'claw <request> — ask the LORD terminal agent' },
        { type: 'output' as const, content: '<any shell command> — execute in workspace shell' },
        { type: 'output' as const, content: 'clear — clear the terminal' },
      ]);
      setInput('');
      return;
    }

    setInput('');
    try {
      const res = await fetch('/api/terminal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, ...(workspaceRoot ? { root: workspaceRoot } : {}) }),
      });
      const data = (await res.json()) as { ok: boolean; stdout?: string; stderr?: string; exitCode?: number; error?: string };
      const outLines: TerminalLine[] = [];
      if (data.stdout) {
        for (const l of data.stdout.split('\n')) outLines.push({ type: 'output', content: l });
      }
      if (data.stderr) {
        for (const l of data.stderr.split('\n')) outLines.push({ type: 'error', content: l });
      }
      if (data.error) outLines.push({ type: 'error', content: data.error });
      if (outLines.length === 0) {
        outLines.push({ type: 'output', content: `(exited with code ${data.exitCode ?? 0})` });
      }
      setLines((prev) => [...prev, ...outLines]);
    } catch (err) {
      setLines((prev) => [
        ...prev,
        { type: 'error', content: err instanceof Error ? err.message : String(err) },
      ]);
    }
  };

  const [activeBottomTab, setActiveBottomTab] = useState<'problems' | 'output' | 'debug' | 'terminal' | 'ports'>('terminal');

  return (
    <div className="flex flex-col h-full bg-background border-t border-border">
      {/* Bottom panel header (Problems | Output | Debug Console | Terminal | Ports) */}
      <div className="flex items-center justify-between px-3 h-8 bg-header border-b border-border shrink-0 select-none">
        <div className="flex items-center gap-4">
          {([
            ['problems', `Problems${problems.length > 0 ? ` (${problems.length})` : ''}`],
            ['output', 'Output'],
            ['debug', 'Debug Console'],
            ['terminal', 'Terminal'],
            ['ports', 'Ports'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveBottomTab(id)}
              className={`text-ui-xs uppercase tracking-wider h-8 border-b-2 transition-colors ${
                activeBottomTab === id
                  ? 'border-brand text-foreground font-medium'
                  : 'border-transparent text-foreground-subtle hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="text-ui-xs text-brand bg-accent px-1.5 py-0.5 rounded">
            claw
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button aria-label="New terminal" className="text-foreground-subtle hover:text-foreground p-1">
            <Plus size={12} />
          </button>
          <button aria-label="Maximize terminal" className="text-foreground-subtle hover:text-foreground p-1">
            <Maximize2 size={12} />
          </button>
          <button onClick={onClose} aria-label="Close terminal" className="text-foreground-subtle hover:text-foreground p-1">
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Panel body */}
      {activeBottomTab === 'terminal' ? (
        <div
          className="flex-1 overflow-y-auto p-2 font-mono text-ui-sm leading-5 cursor-text"
          onClick={() => inputRef.current?.focus()}
        >
        {lines.map((line, i) => (
          <div
            key={i}
            className={
              line.type === 'input' ? 'text-foreground' :
              line.type === 'agent' ? 'text-brand' :
              line.type === 'error' ? 'text-destructive' :
              'text-foreground-subtle'
            }
          >
            {line.content || <br />}
          </div>
        ))}

        {/* Input line */}
        <form onSubmit={handleSubmit} className="flex items-center gap-1 mt-1">
          <span className="text-brand">$</span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="flex-1 bg-transparent text-foreground outline-none font-mono text-ui-sm"
            aria-label="Terminal input"
            autoComplete="off"
            spellCheck={false}
          />
        </form>

        <div ref={bottomRef} />
        </div>
      ) : activeBottomTab === 'ports' ? (
        <div className="flex-1 overflow-y-auto p-3 text-ui-xs font-mono text-foreground-subtle">
          <div className="flex justify-between py-1 border-b border-border text-foreground font-semibold">
            <span>Port</span>
            <span>Local Address</span>
            <span>Process</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-border">
            <span className="text-brand">3000</span>
            <span>http://localhost:3000</span>
            <span>LORD IDE Web (Next.js)</span>
          </div>
        </div>
      ) : activeBottomTab === 'problems' ? (
        <div className="flex-1 overflow-y-auto p-2 text-ui-xs">
          {problems.length === 0 ? (
            <div className="p-2 text-foreground-subtle">No problems have been detected in the workspace.</div>
          ) : (
            problems.map((p, idx) => (
              <div key={`${p.file}-${p.startLineNumber}-${idx}`} className="flex items-center justify-between px-2 py-1 border-b border-border/50 hover:bg-surface-hover">
                <div className="flex items-center gap-2 truncate">
                  <span className={p.severity === 'error' ? 'text-destructive font-semibold' : 'text-warning font-semibold'}>
                    {p.severity.toUpperCase()}
                  </span>
                  <span className="text-foreground truncate">{p.message}</span>
                </div>
                <span className="text-foreground-subtle font-mono shrink-0 ml-2">
                  {p.file}:{p.startLineNumber}:{p.startColumn}
                </span>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 text-ui-xs text-foreground-subtle">
          {activeBottomTab === 'output' && 'LORD IDE runtime, MCP Hub, and DevOps logs appear here.'}
          {activeBottomTab === 'debug' && 'Debug Console ready. Start a debug or test run to inspect evaluation.'}
        </div>
      )}
    </div>
  );
}
