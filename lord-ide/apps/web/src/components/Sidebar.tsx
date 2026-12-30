// LORD IDE — Left Sidebar (real workspace explorer, search, git, extensions, outline, devops, testing, heretic, data-science)

'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ChevronRight,
  ChevronDown,
  FileCode2,
  Folder,
  FolderOpen,
  RefreshCw,
} from 'lucide-react';
import { extractOutlineSymbols } from '@lord/ui';
import type { SidebarPanel } from './ActivityBar';
import { DevOpsPanel } from './panels/DevOpsPanel';
import { TestingPanel } from './panels/TestingPanel';
import { HereticPanel } from './panels/HereticPanel';
import { OutlinePanel } from './panels/OutlinePanel';
import { DataSciencePanel } from './panels/DataSciencePanel';
import { LifecyclePanel } from './panels/LifecyclePanel';
import { DebugPanel } from './panels/DebugPanel';

interface FileEntry {
  name: string;
  path: string;
  type: 'folder' | 'file';
}

interface SidebarProps {
  panel: Exclude<SidebarPanel, null>;
  workspaceRoot?: string;
  workspaceName?: string;
  activeFilePath?: string;
  activeFileContent?: string;
  activeFileLanguage?: string;
  onOpenFile: (filePath: string) => void;
  onOpenFolder?: () => void;
}

export function Sidebar({
  panel,
  workspaceRoot,
  workspaceName = 'lord',
  activeFilePath,
  activeFileContent,
  activeFileLanguage,
  onOpenFile,
  onOpenFolder,
}: SidebarProps) {
  return (
    <div className="w-full h-full bg-sidebar border-r border-border flex flex-col overflow-hidden">
      {/* Panel header */}
      <div className="flex items-center justify-between px-3 h-9 border-b border-border shrink-0 select-none">
        <span className="text-ui-xs font-medium text-foreground-subtle">
          {panel === 'explorer' && 'Explorer'}
          {panel === 'search' && 'Search'}
          {panel === 'git' && 'Source Control'}
          {panel === 'extensions' && 'Extensions'}
          {panel === 'outline' && 'Symbol Outline'}
          {panel === 'devops' && 'DevOps Command Center'}
          {panel === 'testing' && 'Testing Fortress'}
          {panel === 'heretic' && 'Heretic Model Lab'}
          {panel === 'data-science' && 'Data Science Suite'}
          {panel === 'lifecycle' && 'Lifecycle Runs'}
          {panel === 'debug' && 'Debug (DAP)'}
        </span>
        {panel === 'explorer' && onOpenFolder && (
          <button
            onClick={onOpenFolder}
            className="text-ui-xs text-brand hover:underline"
            title="Open Folder (Ctrl+O)"
          >
            Open Folder
          </button>
        )}
      </div>

      {/* Panel content */}
      <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
        {panel === 'explorer' && (
          <FileExplorer
            workspaceRoot={workspaceRoot}
            workspaceName={workspaceName}
            activeFilePath={activeFilePath}
            activeFileContent={activeFileContent}
            activeFileLanguage={activeFileLanguage}
            onOpenFile={onOpenFile}
          />
        )}
        {panel === 'search' && <SearchPanel workspaceRoot={workspaceRoot} onOpenFile={onOpenFile} />}
        {panel === 'git' && <GitPanel workspaceRoot={workspaceRoot} onOpenFile={onOpenFile} />}
        {panel === 'extensions' && <ExtensionsPanel />}
        {panel === 'outline' && <OutlinePanel />}
        {panel === 'devops' && <DevOpsPanel />}
        {panel === 'testing' && <TestingPanel />}
        {panel === 'heretic' && <HereticPanel />}
        {panel === 'data-science' && <DataSciencePanel />}
        {panel === 'lifecycle' && <LifecyclePanel workspaceRoot={workspaceRoot} />}
        {panel === 'debug' && <DebugPanel workspaceRoot={workspaceRoot} />}
      </div>
    </div>
  );
}

function FileExplorer({
  workspaceRoot,
  workspaceName,
  activeFilePath,
  activeFileContent,
  activeFileLanguage,
  onOpenFile,
}: {
  workspaceRoot?: string;
  workspaceName: string;
  activeFilePath?: string;
  activeFileContent?: string;
  activeFileLanguage?: string;
  onOpenFile: (filePath: string) => void;
}) {
  const [childrenMap, setChildrenMap] = useState<Record<string, FileEntry[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ '.': true });
  const [workspaceOpen, setWorkspaceOpen] = useState(true);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [loadingDir, setLoadingDir] = useState<string | null>(null);

  const loadDir = useCallback(async (dir: string) => {
    setLoadingDir(dir);
    try {
      const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
      const res = await fetch(`/api/files?dir=${encodeURIComponent(dir)}${rootQs}`);
      const data = (await res.json()) as { ok: boolean; items?: FileEntry[] };
      if (data.ok && data.items) {
        setChildrenMap((prev) => ({ ...prev, [dir]: data.items! }));
      }
    } catch {
      // ignore offline errors
    } finally {
      setLoadingDir(null);
    }
  }, [workspaceRoot]);

  useEffect(() => {
    setChildrenMap({});
    setExpanded({ '.': true });
    void loadDir('.');
  }, [loadDir]);

  const toggleFolder = (path: string) => {
    const next = !expanded[path];
    setExpanded((prev) => ({ ...prev, [path]: next }));
    if (next && !childrenMap[path]) {
      void loadDir(path);
    }
  };

  const outlineSymbols = useMemo(() => {
    if (!activeFileContent) return [];
    const lang =
      activeFileLanguage === 'python'
        ? 'python'
        : activeFileLanguage === 'rust'
          ? 'rust'
          : 'ts';
    return extractOutlineSymbols(activeFileContent, lang).slice(0, 30);
  }, [activeFileContent, activeFileLanguage]);

  const renderTree = (dir: string, depth: number): React.ReactNode => {
    const items = childrenMap[dir] ?? [];
    return items.map((item) => {
      const isOpen = Boolean(expanded[item.path]);
      const isSelected = activeFilePath === item.path;
      return (
        <React.Fragment key={item.path}>
          <div
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            onClick={() => {
              if (item.type === 'folder') toggleFolder(item.path);
              else onOpenFile(item.path);
            }}
            className={`flex items-center gap-1.5 h-[22px] text-ui-base cursor-pointer pr-2 select-none ${
              isSelected
                ? 'bg-selected text-foreground-inverse'
                : 'text-foreground hover:bg-surface-hover'
            }`}
          >
            {item.type === 'folder' ? (
              <>
                {isOpen ? (
                  <ChevronDown size={12} className="text-foreground-subtle shrink-0" />
                ) : (
                  <ChevronRight size={12} className="text-foreground-subtle shrink-0" />
                )}
                {isOpen ? (
                  <FolderOpen size={14} className="text-brand shrink-0" />
                ) : (
                  <Folder size={14} className="text-brand shrink-0" />
                )}
              </>
            ) : (
              <>
                <span className="w-3 shrink-0" />
                <FileCode2 size={14} className="text-icon-blue shrink-0" />
              </>
            )}
            <span className="truncate">{item.name}</span>
          </div>
          {item.type === 'folder' && isOpen && renderTree(item.path, depth + 1)}
        </React.Fragment>
      );
    });
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 select-none">
      {/* Workspace section */}
      <div className="flex items-center justify-between px-2 h-6 bg-header border-b border-border">
        <button
          onClick={() => setWorkspaceOpen((v) => !v)}
          className="flex items-center gap-1 text-ui-xs font-medium text-foreground"
        >
          {workspaceOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <span>{workspaceName}</span>
        </button>
        <button
          onClick={() => void loadDir('.')}
          title="Refresh Explorer"
          className="text-foreground-subtle hover:text-foreground p-0.5"
        >
          <RefreshCw size={11} className={loadingDir === '.' ? 'animate-spin' : ''} />
        </button>
      </div>

      {workspaceOpen && (
        <div className="flex-1 overflow-y-auto py-1 min-h-0">
          {renderTree('.', 0)}
        </div>
      )}

      {/* Outline accordion (VS Code / Antigravity / Devin style) */}
      <div className="border-t border-border shrink-0">
        <button
          onClick={() => setOutlineOpen((v) => !v)}
          className="w-full flex items-center gap-1 px-2 h-6 text-ui-xs font-medium text-foreground-subtle hover:text-foreground bg-header"
        >
          {outlineOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <span>Outline</span>
        </button>
        {outlineOpen && (
          <div className="max-h-36 overflow-y-auto px-2 py-1 text-ui-xs">
            {outlineSymbols.length === 0 ? (
              <p className="text-foreground-subtlest px-2 py-1">No symbols in active file</p>
            ) : (
              outlineSymbols.map((s) => (
                <div key={`${s.line}-${s.name}`} className="flex justify-between py-0.5 px-1 hover:bg-surface-hover rounded">
                  <span className="truncate text-foreground">{s.name}</span>
                  <span className="text-foreground-subtlest font-mono">L{s.line}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Timeline accordion */}
      <div className="border-t border-border shrink-0">
        <button
          onClick={() => setTimelineOpen((v) => !v)}
          className="w-full flex items-center gap-1 px-2 h-6 text-ui-xs font-medium text-foreground-subtle hover:text-foreground bg-header"
        >
          {timelineOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <span>Timeline</span>
        </button>
        {timelineOpen && (
          <div className="px-3 py-1.5 text-ui-xs text-foreground-subtlest">
            Local file history & Git commits appear here.
          </div>
        )}
      </div>
    </div>
  );
}

function SearchPanel({ workspaceRoot, onOpenFile }: { workspaceRoot?: string; onOpenFile: (filePath: string) => void }) {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Array<{ file: string; line: number; text: string }>>([]);
  const [searching, setSearching] = useState(false);

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) {
      setMatches([]);
      return;
    }
    setSearching(true);
    try {
      const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
      const res = await fetch(`/api/workspace?action=search&q=${encodeURIComponent(query.trim())}${rootQs}`);
      const data = (await res.json()) as { ok: boolean; matches?: Array<{ file: string; line: number; text: string }> };
      if (data.ok) setMatches(data.matches ?? []);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="p-2.5 flex flex-col gap-2">
      <form onSubmit={(e) => void runSearch(e)}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search in workspace (Enter)…"
          className="w-full bg-input border border-input-border rounded px-2 py-1 text-ui-sm text-foreground placeholder-foreground-subtlest outline-none focus:border-input-border-focused"
          aria-label="Search files"
        />
      </form>
      {searching && <p className="text-ui-xs text-foreground-subtle">Searching…</p>}
      <div className="flex flex-col gap-1 overflow-y-auto">
        {matches.map((m, idx) => (
          <button
            key={`${m.file}:${m.line}:${idx}`}
            onClick={() => onOpenFile(m.file)}
            className="text-left px-1.5 py-1 rounded hover:bg-surface-hover transition-colors"
          >
            <div className="flex justify-between text-ui-xs text-foreground truncate">
              <span className="truncate font-medium">{m.file}</span>
              <span className="text-foreground-subtlest font-mono ml-1">:{m.line}</span>
            </div>
            <div className="text-ui-xs text-foreground-subtle truncate font-mono">{m.text}</div>
          </button>
        ))}
        {!searching && query.trim() && matches.length === 0 && (
          <p className="text-ui-xs text-foreground-subtlest">No results found.</p>
        )}
      </div>
    </div>
  );
}

function GitPanel({ workspaceRoot, onOpenFile }: { workspaceRoot?: string; onOpenFile: (filePath: string) => void }) {
  const [branch, setBranch] = useState('main');
  const [changes, setChanges] = useState<Array<{ status: string; file: string }>>([]);
  const [commits, setCommits] = useState<string[]>([]);
  const [commitMsg, setCommitMsg] = useState('');
  const [diffText, setDiffText] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
    const res = await fetch(`/api/workspace?action=gitStatus${rootQs}`);
    const data = (await res.json()) as {
      ok: boolean;
      branch?: string;
      changes?: Array<{ status: string; file: string }>;
      commits?: string[];
    };
    if (data.ok) {
      setBranch(data.branch ?? 'main');
      setChanges(data.changes ?? []);
      setCommits(data.commits ?? []);
    }
  }, [workspaceRoot]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const gitPost = async (action: 'gitStage' | 'gitUnstage' | 'gitCommit', payload: { file?: string; message?: string } = {}) => {
    setBusy(true);
    try {
      await fetch('/api/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload, ...(workspaceRoot ? { root: workspaceRoot } : {}) }),
      });
      if (action === 'gitCommit') setCommitMsg('');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const viewDiff = async (file: string) => {
    const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
    const res = await fetch(`/api/workspace?action=gitDiff&file=${encodeURIComponent(file)}${rootQs}`);
    const data = (await res.json()) as { ok: boolean; diff?: string };
    setDiffText(data.diff || '(no unstaged diff — file may be untracked or staged)');
  };

  return (
    <div className="p-2.5 flex flex-col gap-2.5 text-ui-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-foreground font-medium">
          <span className="w-2 h-2 rounded-full bg-success" />
          <span>{branch}</span>
        </div>
        <button onClick={() => void refresh()} className="text-foreground-subtle hover:text-foreground" title="Refresh Git">
          <RefreshCw size={12} />
        </button>
      </div>

      <input
        type="text"
        value={commitMsg}
        onChange={(e) => setCommitMsg(e.target.value)}
        placeholder="Commit message…"
        className="w-full bg-input border border-input-border rounded px-2 py-1 text-ui-sm text-foreground outline-none focus:border-input-border-focused"
      />
      <div className="flex gap-1.5">
        <button
          disabled={busy || !commitMsg.trim()}
          onClick={() => void gitPost('gitCommit', { message: commitMsg })}
          className="flex-1 py-1 rounded bg-primary text-primary-foreground font-medium disabled:opacity-40"
        >
          Commit
        </button>
        <button
          disabled={busy || changes.length === 0}
          onClick={() => void gitPost('gitStage')}
          className="px-2 py-1 rounded bg-surface hover:bg-surface-hover border border-border text-foreground disabled:opacity-40"
        >
          Stage All
        </button>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-ui-xs font-medium text-foreground-subtle">
          Changes ({changes.length})
        </span>
        {changes.length === 0 ? (
          <p className="text-foreground-subtlest">Working tree clean.</p>
        ) : (
          changes.map((c) => (
            <div key={c.file} className="flex items-center justify-between gap-1 px-1 py-0.5 rounded hover:bg-surface-hover">
              <button
                onClick={() => {
                  onOpenFile(c.file);
                  void viewDiff(c.file);
                }}
                className="truncate text-left text-foreground flex-1"
              >
                {c.file}
              </button>
              <span className="font-mono text-warning shrink-0">{c.status.trim() || 'M'}</span>
              <button
                onClick={() => void gitPost('gitStage', { file: c.file })}
                className="text-brand hover:underline shrink-0"
                title="Stage"
              >
                +
              </button>
            </div>
          ))
        )}
      </div>

      {diffText && (
        <pre className="bg-background border border-border rounded p-1.5 font-mono text-[11px] text-foreground-subtle max-h-32 overflow-auto whitespace-pre-wrap">
          {diffText}
        </pre>
      )}

      {commits.length > 0 && (
        <div className="flex flex-col gap-1 pt-1 border-t border-border">
          <span className="text-ui-xs font-medium text-foreground-subtle">Recent Commits</span>
          {commits.map((c) => (
            <div key={c} className="truncate font-mono text-foreground-subtle">
              {c}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ExtensionsPanel() {
  return (
    <div className="p-3">
      <input
        type="text"
        placeholder="Search extensions & MCP..."
        className="w-full bg-input border border-input-border rounded px-2 py-1 text-ui-base text-foreground placeholder-foreground-subtlest outline-none focus:border-input-border-focused"
        aria-label="Search extensions"
      />
      <p className="mt-3 text-ui-sm text-foreground-subtle">Browse LORD IDE extensions, Skills, and MCP connectors.</p>
    </div>
  );
}
