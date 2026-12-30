'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bug, Play, Square, Send, RefreshCw } from 'lucide-react';

interface DapEvent {
  seq?: number;
  type?: string;
  command?: string;
  event?: string;
  success?: boolean;
  message?: string;
  body?: unknown;
}

interface DapSession {
  id: string;
  name: string;
  state: string;
}

export function DebugPanel({ workspaceRoot }: { workspaceRoot?: string }) {
  const [sessions, setSessions] = useState<DapSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [state, setState] = useState('idle');
  const [events, setEvents] = useState<DapEvent[]>([]);
  const [stderrTail, setStderrTail] = useState('');
  const [command, setCommand] = useState('');
  const [argsText, setArgsText] = useState('[]');
  const [launchText, setLaunchText] = useState('{}');
  const [requestCommand, setRequestCommand] = useState('threads');
  const [requestArgs, setRequestArgs] = useState('{}');
  const [lastResult, setLastResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sinceRef = useRef(0);

  const post = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await fetch('/api/dap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return (await res.json()) as Record<string, unknown> & { ok?: boolean; error?: string };
    },
    [],
  );

  const refreshSessions = useCallback(async () => {
    const data = await post({ action: 'list' });
    if (data.ok) setSessions((data.sessions as DapSession[]) ?? []);
  }, [post]);

  useEffect(() => {
    void refreshSessions();
  }, [refreshSessions]);

  useEffect(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
    if (!activeId) return;
    pollRef.current = setInterval(async () => {
      const data = await post({ action: 'poll', sessionId: activeId, since: sinceRef.current });
      if (!data.ok) return;
      const evts = (data.events as DapEvent[]) ?? [];
      if (evts.length > 0) {
        sinceRef.current = Number(data.total ?? sinceRef.current + evts.length);
        setEvents((prev) => [...prev, ...evts].slice(-300));
      }
      setState(String(data.state ?? ''));
      setStderrTail(String(data.stderrTail ?? ''));
    }, 1000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [activeId, post]);

  const start = async () => {
    setBusy(true);
    setError('');
    setEvents([]);
    sinceRef.current = 0;
    try {
      const args = JSON.parse(argsText || '[]') as string[];
      const launch = JSON.parse(launchText || '{}') as Record<string, unknown>;
      const data = await post({
        action: 'start',
        command,
        args,
        ...(workspaceRoot ? { cwd: workspaceRoot } : {}),
        ...(Object.keys(launch).length > 0 ? { launch } : {}),
      });
      if (!data.ok) {
        setError(String(data.error ?? 'start failed'));
        return;
      }
      setActiveId(String(data.sessionId));
      setState(String(data.state ?? 'running'));
      setLastResult(JSON.stringify({ capabilities: data.capabilities, configResult: data.configResult }, null, 2).slice(0, 4000));
      await refreshSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const sendRequest = async () => {
    if (!activeId) return;
    setBusy(true);
    setError('');
    try {
      const args = JSON.parse(requestArgs || '{}') as unknown;
      const data = await post({ action: 'request', sessionId: activeId, command: requestCommand, arguments: args });
      if (data.ok) setLastResult(JSON.stringify(data.result ?? null, null, 2).slice(0, 4000));
      else setError(String(data.error ?? 'request failed'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (!activeId) return;
    await post({ action: 'stop', sessionId: activeId });
    setActiveId(null);
    setState('idle');
    void refreshSessions();
  };

  return (
    <div className="p-2.5 flex flex-col gap-2 text-ui-sm">
      <div className="flex items-center gap-2 text-foreground font-medium">
        <Bug size={14} className="text-brand" />
        <span>Debug (DAP)</span>
      </div>

      {sessions.length > 0 && (
        <div className="flex flex-col gap-1">
          {sessions.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setActiveId(s.id === activeId ? null : s.id);
                setEvents([]);
                sinceRef.current = 0;
              }}
              className={`flex items-center justify-between px-2 py-1 rounded border text-ui-xs ${
                s.id === activeId ? 'border-brand bg-selected/50' : 'border-border bg-surface hover:bg-surface-hover'
              }`}
            >
              <span className="truncate text-foreground">{s.name}</span>
              <span className="text-foreground-subtlest">{s.state}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <input
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder="Adapter command, e.g. debugpy --listen"
          className="w-full bg-input border border-input-border rounded px-2 py-1 font-mono text-ui-xs text-foreground outline-none focus:border-input-border-focused"
        />
        <input
          value={argsText}
          onChange={(e) => setArgsText(e.target.value)}
          placeholder='Adapter args JSON, e.g. ["--listen", "5678"]'
          className="w-full bg-input border border-input-border rounded px-2 py-1 font-mono text-ui-xs text-foreground outline-none focus:border-input-border-focused"
        />
        <input
          value={launchText}
          onChange={(e) => setLaunchText(e.target.value)}
          placeholder='Optional launch config JSON, e.g. {"program":"app.py","cwd":"."}'
          className="w-full bg-input border border-input-border rounded px-2 py-1 font-mono text-ui-xs text-foreground outline-none focus:border-input-border-focused"
        />
        <div className="flex gap-1.5">
          <button
            disabled={busy || !command.trim()}
            onClick={() => void start()}
            className="flex-1 flex items-center justify-center gap-1 py-1 rounded bg-primary text-primary-foreground text-ui-xs disabled:opacity-40"
          >
            <Play size={11} /> Start adapter
          </button>
          <button
            disabled={!activeId}
            onClick={() => void stop()}
            className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-danger/20 text-danger text-ui-xs disabled:opacity-40"
          >
            <Square size={11} /> Stop
          </button>
        </div>
      </div>

      {activeId && (
        <>
          <div className="flex items-center justify-between text-ui-xs text-foreground-subtle">
            <span>
              session <span className="font-mono">{activeId}</span> · {state}
            </span>
            <button onClick={() => setEvents([])} className="hover:text-foreground" title="Clear events">
              <RefreshCw size={11} />
            </button>
          </div>

          <div className="flex gap-1">
            <input
              value={requestCommand}
              onChange={(e) => setRequestCommand(e.target.value)}
              placeholder="DAP request, e.g. threads"
              className="flex-1 bg-input border border-input-border rounded px-2 py-1 font-mono text-ui-xs text-foreground outline-none focus:border-input-border-focused"
            />
            <input
              value={requestArgs}
              onChange={(e) => setRequestArgs(e.target.value)}
              placeholder="{}"
              className="w-24 bg-input border border-input-border rounded px-2 py-1 font-mono text-ui-xs text-foreground outline-none focus:border-input-border-focused"
            />
            <button
              disabled={busy || !requestCommand.trim()}
              onClick={() => void sendRequest()}
              className="px-2 py-1 rounded bg-surface hover:bg-surface-hover border border-border text-foreground disabled:opacity-40"
              title="Send DAP request"
            >
              <Send size={11} />
            </button>
          </div>

          {lastResult && (
            <pre className="bg-background border border-border rounded p-1.5 font-mono text-[10px] text-foreground-subtle max-h-28 overflow-auto whitespace-pre-wrap break-all">
              {lastResult}
            </pre>
          )}
          {error && <p className="text-ui-xs text-danger">{error}</p>}

          <div className="flex flex-col gap-0.5 max-h-40 overflow-y-auto">
            {events.length === 0 && (
              <p className="text-ui-xs text-foreground-subtlest">Waiting for DAP events (initialized, output, stopped)…</p>
            )}
            {events.slice(-60).map((ev, i) => (
              <div key={i} className="font-mono text-[10px] text-foreground-subtle truncate">
                <span className={ev.type === 'event' ? 'text-info' : ev.success === false ? 'text-danger' : 'text-foreground-subtlest'}>
                  {ev.type}
                </span>{' '}
                {ev.event ?? ev.command}
                {ev.message ? ` — ${ev.message}` : ''}
              </div>
            ))}
          </div>

          {stderrTail && (
            <details className="text-ui-xs">
              <summary className="text-foreground-subtle cursor-pointer">Adapter stderr</summary>
              <pre className="bg-background border border-border rounded p-1.5 font-mono text-[10px] text-foreground-subtlest max-h-24 overflow-auto whitespace-pre-wrap">
                {stderrTail}
              </pre>
            </details>
          )}
        </>
      )}
    </div>
  );
}
