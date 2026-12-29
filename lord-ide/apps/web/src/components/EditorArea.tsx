// LORD IDE — Monaco-based editor area with real file tabs & breadcrumbs

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, ChevronRight, FileCode2, Save, Sparkles, Check, Loader2 } from 'lucide-react';
import { registerLspProviders, registerOperationalGrammars, type LspRequestContext } from '@/lib/lsp-monaco';

let lspProvidersRegistered = false;

const MonacoEditorLazy = React.lazy(() =>
  import('@monaco-editor/react').then((m) => ({ default: m.default })),
);

export interface EditorTab {
  id: string;
  label: string;
  path?: string;
  language: string;
  content: string;
  dirty: boolean;
}

export interface EditorDiagnostic {
  file: string;
  message: string;
  severity: 'error' | 'warning' | 'info';
  startLineNumber: number;
  startColumn: number;
}

interface EditorAreaProps {
  tabs: EditorTab[];
  activeTabId: string;
  fontSize?: number;
  workspaceName?: string;
  workspaceRoot?: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onChangeContent: (id: string, value: string) => void;
  onSaveTab: (id: string) => void;
  onDiagnosticsChange?: (file: string, diagnostics: EditorDiagnostic[]) => void;
}

export function EditorArea({
  tabs,
  activeTabId,
  fontSize = 13,
  workspaceName = 'lord',
  workspaceRoot,
  onSelectTab,
  onCloseTab,
  onChangeContent,
  onSaveTab,
  onDiagnosticsChange,
}: EditorAreaProps) {
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const [quickEditOpen, setQuickEditOpen] = useState(false);
  const [quickEditPrompt, setQuickEditPrompt] = useState('');
  const [quickEditLoading, setQuickEditLoading] = useState(false);
  const [pendingDiff, setPendingDiff] = useState<{ tabId: string; original: string; proposed: string } | null>(null);
  const lspCtxRef = useRef<LspRequestContext>({});

  useEffect(() => {
    lspCtxRef.current = {
      ...(activeTab?.path ? { filePath: activeTab.path } : {}),
      ...(workspaceRoot ? { workspaceRoot } : {}),
    };
  }, [activeTab?.path, workspaceRoot]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeTab) onSaveTab(activeTab.id);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (activeTab) setQuickEditOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, onSaveTab]);

  useEffect(() => {
    if (!activeTab?.path || !onDiagnosticsChange) return;
    if (activeTab.language === 'plaintext' || activeTab.language === 'markdown') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/lsp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'didChange',
            language: activeTab.language,
            filePath: activeTab.path,
            content: activeTab.content,
            ...(workspaceRoot ? { workspaceRoot } : {}),
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          available?: boolean;
          diagnostics?: Array<{
            message: string;
            severity?: number;
            range: { start: { line: number; character: number } };
          }>;
        };
        if (cancelled || !data.ok || !data.available) return;
        const mapped: EditorDiagnostic[] = (data.diagnostics ?? []).map((d) => ({
          file: activeTab.path!,
          message: d.message,
          severity: d.severity === 1 ? 'error' : d.severity === 2 ? 'warning' : 'info',
          startLineNumber: d.range.start.line + 1,
          startColumn: d.range.start.character + 1,
        }));
        onDiagnosticsChange(activeTab.path!, mapped);
      } catch {
        // ignore if LSP unavailable
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeTab?.path, activeTab?.language, activeTab?.content, onDiagnosticsChange, workspaceRoot]);

  const runQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab || !quickEditPrompt.trim()) return;
    setQuickEditLoading(true);
    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentType: 'code',
          activeFilePath: activeTab.path,
          message: `Edit the following ${activeTab.language} file (${activeTab.label}) according to this instruction: "${quickEditPrompt.trim()}". Prefer Void Fast Apply <<<<<<< ORIGINAL / ======= / >>>>>>> UPDATED blocks, or return the updated file in a fenced code block.\n\n\`\`\`${activeTab.language}\n${activeTab.content}\n\`\`\``,
        }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Agent API error: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let reply = '';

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
          if (event === 'delta' && typeof data.delta === 'string') {
            reply += data.delta;
          } else if (event === 'error' && typeof data.message === 'string') {
            throw new Error(data.message);
          }
        }
      }

      const applyRes = await fetch('/api/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ originalContent: activeTab.content, llmResponse: reply }),
      });
      const applied = (await applyRes.json()) as { ok?: boolean; newContent?: string };
      const proposed = applied.ok && applied.newContent ? applied.newContent : reply;
      if (proposed.trim()) {
        setPendingDiff({ tabId: activeTab.id, original: activeTab.content, proposed });
      }
    } finally {
      setQuickEditLoading(false);
    }
  };

  const breadcrumbs = (activeTab?.path ?? activeTab?.label ?? '').split('/').filter(Boolean);

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-background">
      {/* Tab bar */}
      <div className="flex items-center bg-header border-b border-border overflow-x-auto shrink-0 h-9">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab?.id;
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`
                flex items-center gap-1.5 px-3 h-9 cursor-pointer select-none
                border-r border-border text-ui-base shrink-0 transition-colors
                ${isActive
                  ? 'bg-background text-foreground border-t-2 border-t-brand'
                  : 'bg-header text-foreground-subtle hover:bg-surface-hover hover:text-foreground'
                }
              `}
            >
              <FileCode2 size={13} className="text-icon-blue shrink-0" />
              <span className="truncate max-w-[160px]">
                {tab.label}
                {tab.dirty ? ' •' : ''}
              </span>
              {tab.dirty && tab.path && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSaveTab(tab.id);
                  }}
                  className="text-foreground-subtle hover:text-foreground p-0.5"
                  title="Save (Ctrl+S)"
                >
                  <Save size={11} />
                </button>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
                className="text-foreground-subtle hover:text-foreground rounded p-0.5 ml-0.5"
                aria-label={`Close ${tab.label}`}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Breadcrumbs bar + Void Ctrl+K Quick Edit trigger */}
      {activeTab && (
        <div className="flex items-center justify-between px-3 h-6 bg-background border-b border-border text-ui-xs text-foreground-subtle shrink-0 select-none overflow-hidden">
          <div className="flex items-center gap-1 overflow-hidden">
            <span className="text-foreground-subtlest">{workspaceName}</span>
            {breadcrumbs.map((part, idx) => (
              <React.Fragment key={idx}>
                <ChevronRight size={11} className="text-foreground-subtlest shrink-0" />
                <span className={idx === breadcrumbs.length - 1 ? 'text-foreground truncate' : 'truncate'}>
                  {part}
                </span>
              </React.Fragment>
            ))}
          </div>
          <button
            onClick={() => setQuickEditOpen((v) => !v)}
            className="flex items-center gap-1 text-brand hover:underline shrink-0 ml-2"
            title="Void Inline Quick Edit (Ctrl+K)"
          >
            <Sparkles size={11} />
            <span>Quick Edit (Ctrl+K)</span>
          </button>
        </div>
      )}

      {/* Void Ctrl+K Inline Quick Edit Bar */}
      {quickEditOpen && activeTab && (
        <form
          onSubmit={(e) => void runQuickEdit(e)}
          className="flex items-center gap-2 px-3 py-1.5 bg-header border-b border-brand/40 shrink-0"
        >
          <Sparkles size={13} className="text-brand shrink-0" />
          <input
            autoFocus
            type="text"
            value={quickEditPrompt}
            onChange={(e) => setQuickEditPrompt(e.target.value)}
            placeholder={`Edit ${activeTab.label} with AI (e.g. "add error handling")…`}
            className="flex-1 bg-input border border-input-border-focused rounded px-2.5 py-1 text-ui-xs text-foreground outline-none"
          />
          <button
            type="submit"
            disabled={quickEditLoading || !quickEditPrompt.trim()}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-primary-foreground text-ui-xs font-medium disabled:opacity-50"
          >
            {quickEditLoading ? <Loader2 size={11} className="animate-spin" /> : 'Generate Diff'}
          </button>
          <button
            type="button"
            onClick={() => setQuickEditOpen(false)}
            className="text-foreground-subtle hover:text-foreground p-0.5"
          >
            <X size={13} />
          </button>
        </form>
      )}

      {/* Void DiffZone Accept / Reject Preview */}
      {pendingDiff && activeTab?.id === pendingDiff.tabId && (
        <div className="flex flex-col border-b border-border bg-card shrink-0">
          <div className="flex items-center justify-between px-3 py-1.5 bg-accent border-b border-border text-ui-xs">
            <span className="font-medium text-foreground">DiffZone Preview — Review proposed edit</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  onChangeContent(pendingDiff.tabId, pendingDiff.proposed);
                  setPendingDiff(null);
                  setQuickEditOpen(false);
                  setQuickEditPrompt('');
                }}
                className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-success text-success-foreground font-medium"
              >
                <Check size={11} />
                <span>Accept</span>
              </button>
              <button
                onClick={() => setPendingDiff(null)}
                className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-destructive text-destructive-foreground font-medium"
              >
                <X size={11} />
                <span>Reject</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 max-h-40 overflow-auto font-mono text-[11px] divide-x divide-border">
            <pre className="p-2 bg-diff-removed text-diff-removed-foreground whitespace-pre-wrap">{pendingDiff.original.slice(0, 1200)}</pre>
            <pre className="p-2 bg-diff-added text-diff-added-foreground whitespace-pre-wrap">{pendingDiff.proposed.slice(0, 1200)}</pre>
          </div>
        </div>
      )}

      {/* Editor surface */}
      <div className="flex-1 min-h-0">
        {activeTab ? (
          <React.Suspense
            fallback={
              <div className="flex items-center justify-center h-full text-ui-sm text-foreground-subtle">
                Loading editor…
              </div>
            }
          >
            <MonacoEditorLazy
              key={activeTab.id}
              height="100%"
              path={activeTab.path ?? activeTab.label}
              language={activeTab.language}
              value={activeTab.content}
              theme="lord-dark"
              beforeMount={(monaco) => {
                monaco.editor.defineTheme('lord-dark', {
                  base: 'vs-dark',
                  inherit: true,
                  rules: [
                    { token: 'comment', foreground: '6b6b6b', fontStyle: 'italic' },
                    { token: 'keyword', foreground: 'c8a97e' },
                    { token: 'string', foreground: '7ee2a8' },
                    { token: 'number', foreground: 'f59e0b' },
                    { token: 'type', foreground: '7fb0d4' },
                    { token: 'function', foreground: 'd4d4d4' },
                    { token: 'variable', foreground: 'd4d4d4' },
                  ],
                  colors: {
                    'editor.background': '#0d0d0d',
                    'editor.foreground': '#d4d4d4',
                    'editor.lineHighlightBackground': '#141414',
                    'editorLineNumber.foreground': '#6b6b6b',
                    'editorCursor.foreground': '#c8a97e',
                    'editor.selectionBackground': '#2a2d2e',
                    'editor.inactiveSelectionBackground': '#1f1f1f',
                    'editorWidget.background': '#1a1a1a',
                    'editorWidget.border': '#2d2d2d',
                    'minimap.background': '#0d0d0d',
                  },
                });
                registerOperationalGrammars(monaco);
                if (!lspProvidersRegistered) {
                  lspProvidersRegistered = true;
                  registerLspProviders(monaco, () => lspCtxRef.current);
                }
                monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
                  target: monaco.languages.typescript.ScriptTarget.ESNext,
                  module: monaco.languages.typescript.ModuleKind.ESNext,
                  moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
                  jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
                  allowNonTsExtensions: true,
                  strict: true,
                  noEmit: true,
                });
                monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
                  target: monaco.languages.typescript.ScriptTarget.ESNext,
                  allowNonTsExtensions: true,
                  checkJs: true,
                });
              }}
              onValidate={(markers) => {
                if (!onDiagnosticsChange || !activeTab) return;
                const file = activeTab.path ?? activeTab.label;
                const mapped: EditorDiagnostic[] = markers.map((m) => ({
                  file,
                  message: m.message,
                  severity: m.severity >= 8 ? 'error' : m.severity >= 4 ? 'warning' : 'info',
                  startLineNumber: m.startLineNumber,
                  startColumn: m.startColumn,
                }));
                onDiagnosticsChange(file, mapped);
              }}
              onChange={(val) => onChangeContent(activeTab.id, val ?? '')}
              options={{
                fontSize,
                fontFamily: 'var(--font-mono)',
                minimap: { enabled: true },
                scrollBeyondLastLine: false,
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                renderLineHighlight: 'all',
                padding: { top: 8 },
                wordWrap: 'on',
              }}
            />
          </React.Suspense>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-foreground-subtle select-none gap-2">
            <span className="text-ui-lg font-medium text-foreground">LORD IDE</span>
            <span className="text-ui-sm">Select a file from the Explorer or press Ctrl+P to open a file.</span>
          </div>
        )}
      </div>
    </div>
  );
}
