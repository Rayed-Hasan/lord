// LORD IDE Web — Main IDE shell layout (VS Code / Antigravity / Devin style)
// Features: Top Menu Bar (File, Edit, Selection, View, Go, Run, Terminal, Help),
// Quick Open (Ctrl+P), Command Palette (Ctrl+Shift+P), Settings & BYOA (Ctrl+,),
// Top-Right Layout Toggles, Drag-to-Resize Split Panes, and Real Workspace File Opening.

'use client';

import React, { useState, useCallback, useEffect } from 'react';
import {
  Search,
  PanelLeft,
  PanelBottom,
  PanelRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { ActivityBar, type SidebarPanel } from './ActivityBar';
import { Sidebar } from './Sidebar';
import { EditorArea, type EditorDiagnostic, type EditorTab } from './EditorArea';
import { AgentSidebar } from './AgentSidebar';
import { StatusBar } from './StatusBar';
import { Terminal } from './Terminal';
import { SettingsModal, loadIdeSettings, type IdeSettings } from './SettingsModal';

const INITIAL_TABS: EditorTab[] = [
  {
    id: 'welcome',
    label: 'Welcome',
    path: 'README.md',
    language: 'markdown',
    content: `# Welcome to LORD IDE

> **L**ayer of **O**rchestrated **R**ational **D**evelopment

- Click any file in the **Explorer** to open and edit it (\`Ctrl+S\` to save).
- Press **\`Ctrl+K\`** inside any file for Void-style AI inline Quick Edit + DiffZone Accept/Reject.
- Drag the borders between the **Left Sidebar**, **Terminal**, and **Agent Sidebar** to resize them.
- Press **\`Ctrl+Shift+P\`** for the Command Palette or **\`Ctrl+P\`** for Quick Open.
`,
    dirty: false,
  },
];

type MenuKey = 'File' | 'Edit' | 'Selection' | 'View' | 'Go' | 'Run' | 'Terminal' | 'Help';

function guessLanguage(filePath: string): string {
  const name = filePath.split('/').pop()?.toLowerCase() ?? '';
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  const byExt: Record<string, string> = {
    '.ts': 'typescript', '.tsx': 'typescript', '.js': 'javascript', '.jsx': 'javascript',
    '.py': 'python', '.rs': 'rust', '.go': 'go', '.c': 'c', '.h': 'c', '.cpp': 'cpp', '.hpp': 'cpp',
    '.json': 'json', '.md': 'markdown', '.css': 'css', '.html': 'html',
    '.yaml': 'yaml', '.yml': 'yaml', '.toml': 'ini',
    '.tf': 'hcl', '.tfvars': 'hcl', '.hcl': 'hcl',
    '.sh': 'shell', '.bash': 'shell', '.ps1': 'powershell', '.psm1': 'powershell',
    '.sql': 'sql', '.rego': 'rego', '.promql': 'promql', '.logql': 'logql',
  };
  if (byExt[ext]) return byExt[ext]!;
  if (/^dockerfile(\.|$)/.test(name) || name.endsWith('.dockerfile')) return 'dockerfile';
  return 'plaintext';
}

export function IDEShell() {
  const [agentSidebarOpen, setAgentSidebarOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [activeSidebarPanel, setActiveSidebarPanel] = useState<SidebarPanel>('explorer');

  // Resizable panel dimensions
  const [leftWidth, setLeftWidth] = useState(256);
  const [rightWidth, setRightWidth] = useState(340);
  const [bottomHeight, setBottomHeight] = useState(210);

  // Open editor tabs & modals
  const [tabs, setTabs] = useState<EditorTab[]>(INITIAL_TABS);
  const [activeTabId, setActiveTabId] = useState<string>('welcome');
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const [quickOpenVisible, setQuickOpenVisible] = useState(false);
  const [quickOpenPath, setQuickOpenPath] = useState('');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<IdeSettings>(() => loadIdeSettings());
  const [workspaceRoot, setWorkspaceRoot] = useState<string>('');
  const [workspaceName, setWorkspaceName] = useState<string>('lord');
  const [diagnosticsByFile, setDiagnosticsByFile] = useState<Record<string, EditorDiagnostic[]>>({});
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [openFolderModal, setOpenFolderModal] = useState(false);
  const [folderInput, setFolderInput] = useState('');

  const handleOpenFolder = useCallback(async () => {
    const lordApi = (window as unknown as { lord?: { workspaceOpenFolder?: () => Promise<string | null> } }).lord;
    if (lordApi?.workspaceOpenFolder) {
      const chosen = await lordApi.workspaceOpenFolder();
      if (chosen) {
        setWorkspaceRoot(chosen);
        setWorkspaceName(chosen.split(/[\\/]/).filter(Boolean).pop() ?? chosen);
        setTabs([]);
        setActiveTabId('');
      }
      return;
    }
    setFolderInput(workspaceRoot);
    setOpenFolderModal(true);
  }, [workspaceRoot]);

  const handleDiagnosticsChange = useCallback((file: string, list: EditorDiagnostic[]) => {
    setDiagnosticsByFile((prev) => ({ ...prev, [file]: list }));
  }, []);

  const allProblems = Object.values(diagnosticsByFile).flat();

  const openFile = useCallback(async (filePath: string) => {
    const existing = tabs.find((t) => t.path === filePath);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    try {
      const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
      const res = await fetch(`/api/files?file=${encodeURIComponent(filePath)}${rootQs}`);
      const data = (await res.json()) as {
        ok: boolean;
        path?: string;
        language?: string;
        content?: string;
      };
      if (!data.ok || typeof data.content !== 'string') return;
      const label = filePath.split('/').pop() ?? filePath;
      const newTab: EditorTab = {
        id: filePath,
        label,
        path: filePath,
        language: data.language ?? 'plaintext',
        content: data.content,
        dirty: false,
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.id);
    } catch {
      // ignore read errors
    }
  }, [tabs, workspaceRoot]);

  const saveTab = useCallback(async (id: string) => {
    const tab = tabs.find((t) => t.id === id);
    if (!tab?.path) return;
    await fetch('/api/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file: tab.path,
        content: tab.content,
        ...(workspaceRoot ? { root: workspaceRoot } : {}),
      }),
    });
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, dirty: false } : t)));
  }, [tabs, workspaceRoot]);

  const closeTab = (id: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        setActiveTabId(next[next.length - 1]?.id ?? '');
      }
      return next;
    });
  };

  const changeTabContent = (id: string, value: string) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, content: value, dirty: true } : t)));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setQuickOpenVisible((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setTerminalOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setActiveSidebarPanel((p) => (p ? null : 'explorer'));
      } else if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (e.key === 'Escape') {
        setOpenMenu(null);
        setQuickOpenVisible(false);
        setCommandPaletteOpen(false);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Poll lifecycle runs so pending remote-mutation approvals surface as a badge.
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
        const res = await fetch(`/api/lifecycle?view=runs${rootQs}`);
        const data = (await res.json()) as {
          ok?: boolean;
          runs?: Array<{ pendingApprovals?: number }>;
        };
        if (cancelled || !data.ok) return;
        const total = (data.runs ?? []).reduce((sum, r) => sum + (r.pendingApprovals ?? 0), 0);
        setPendingApprovals(total);
      } catch {
        // API unavailable — keep last known count
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 15_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [workspaceRoot]);

  const startDragLeft = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftWidth;
    const onMove = (ev: MouseEvent) => {
      setLeftWidth(Math.min(520, Math.max(180, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startDragRight = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;
    const onMove = (ev: MouseEvent) => {
      setRightWidth(Math.min(640, Math.max(240, startW - (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startDragBottom = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = bottomHeight;
    const onMove = (ev: MouseEvent) => {
      setBottomHeight(Math.min(500, Math.max(110, startH - (ev.clientY - startY))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const MENUS: Record<MenuKey, Array<{ label: string; shortcut?: string; onClick: () => void }>> = {
    File: [
      {
        label: 'New Untitled File',
        onClick: () => {
          const id = `untitled-${Date.now()}`;
          setTabs((p) => [...p, { id, label: 'Untitled', language: 'typescript', content: '', dirty: true }]);
          setActiveTabId(id);
        },
      },
      { label: 'Open Folder…', shortcut: 'Ctrl+O', onClick: () => void handleOpenFolder() },
      { label: 'Open File by Path…', shortcut: 'Ctrl+P', onClick: () => setQuickOpenVisible(true) },
      { label: 'Save Active File', shortcut: 'Ctrl+S', onClick: () => void saveTab(activeTabId) },
      { label: 'Settings & BYOA…', shortcut: 'Ctrl+,', onClick: () => setSettingsOpen(true) },
    ],
    Edit: [
      { label: 'Toggle Symbol Outline', onClick: () => setActiveSidebarPanel('outline') },
      { label: 'Search in Workspace', onClick: () => setActiveSidebarPanel('search') },
    ],
    Selection: [
      { label: 'Explorer Sidebar', shortcut: 'Ctrl+B', onClick: () => setActiveSidebarPanel((p) => (p ? null : 'explorer')) },
    ],
    View: [
      { label: 'Command Palette…', shortcut: 'Ctrl+Shift+P', onClick: () => setCommandPaletteOpen(true) },
      { label: 'Explorer', onClick: () => setActiveSidebarPanel('explorer') },
      { label: 'Source Control (Git)', onClick: () => setActiveSidebarPanel('git') },
      { label: 'DevOps Command Center', onClick: () => setActiveSidebarPanel('devops') },
      { label: 'Testing Fortress', onClick: () => setActiveSidebarPanel('testing') },
      { label: 'Heretic Model Lab', onClick: () => setActiveSidebarPanel('heretic') },
      { label: 'Data Science Suite', onClick: () => setActiveSidebarPanel('data-science') },
      { label: 'Lifecycle Runs', onClick: () => setActiveSidebarPanel('lifecycle') },
      { label: 'Debug (DAP)', onClick: () => setActiveSidebarPanel('debug') },
      { label: 'Toggle Agent Sidebar', onClick: () => setAgentSidebarOpen((v) => !v) },
    ],
    Go: [
      { label: 'Go to File…', shortcut: 'Ctrl+P', onClick: () => setQuickOpenVisible(true) },
      { label: 'Go to Symbol Outline', onClick: () => setActiveSidebarPanel('outline') },
    ],
    Run: [
      { label: 'Open Testing Fortress (Selenium / Playwright)', onClick: () => setActiveSidebarPanel('testing') },
      { label: 'Open DevOps Command Center', onClick: () => setActiveSidebarPanel('devops') },
      { label: 'Open Lifecycle Runs', onClick: () => setActiveSidebarPanel('lifecycle') },
      { label: 'Open Debug (DAP)', onClick: () => setActiveSidebarPanel('debug') },
    ],
    Terminal: [
      { label: 'Toggle Integrated Terminal', shortcut: 'Ctrl+`', onClick: () => setTerminalOpen((v) => !v) },
    ],
    Help: [
      { label: 'Open Welcome Page', onClick: () => setActiveTabId('welcome') },
    ],
  };

  const activeTab = tabs.find((t) => t.id === activeTabId);

  return (
    <div
      className="flex flex-col h-screen w-screen overflow-hidden bg-background text-foreground"
      onClick={() => openMenu && setOpenMenu(null)}
    >
      {/* Top Title & Menu Bar */}
      <div className="relative flex items-center justify-between h-9 bg-header border-b border-border px-2.5 select-none shrink-0 z-30">
        <div className="flex items-center gap-1">
          <span className="text-ui-xs font-bold tracking-wider text-brand px-2 mr-1">
            LORD IDE
          </span>
          {(Object.keys(MENUS) as MenuKey[]).map((key) => (
            <div key={key} className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenu((prev) => (prev === key ? null : key));
                }}
                className={`px-2 py-1 rounded text-ui-sm transition-colors ${
                  openMenu === key
                    ? 'bg-surface-hover text-foreground'
                    : 'text-foreground-subtle hover:bg-surface-hover hover:text-foreground'
                }`}
              >
                {key}
              </button>
              {openMenu === key && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-full mt-0.5 w-64 bg-menu border border-popover-border rounded-md shadow-xl py-1 z-50"
                >
                  {MENUS[key].map((item) => (
                    <button
                      key={item.label}
                      onClick={() => {
                        item.onClick();
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center justify-between px-3 py-1.5 text-ui-sm text-foreground hover:bg-menu-hover text-left"
                    >
                      <span>{item.label}</span>
                      {item.shortcut && (
                        <span className="text-ui-xs text-foreground-subtle">{item.shortcut}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="hidden md:flex items-center gap-1.5 flex-1 max-w-md mx-4">
          <button className="p-1 text-foreground-subtle hover:text-foreground rounded" title="Back">
            <ChevronLeft size={14} />
          </button>
          <button className="p-1 text-foreground-subtle hover:text-foreground rounded" title="Forward">
            <ChevronRight size={14} />
          </button>
          <button
            onClick={() => setQuickOpenVisible(true)}
            className="flex-1 flex items-center justify-center gap-2 h-6 bg-input border border-input-border hover:border-input-border-hover rounded-md px-3 text-ui-xs text-foreground-subtle"
          >
            <Search size={12} />
            <span>{workspaceName} — Open File (Ctrl+P)</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveSidebarPanel((p) => (p ? null : 'explorer'))}
            title="Toggle Primary Sidebar (Ctrl+B)"
            className={`p-1.5 rounded hover:bg-surface-hover ${activeSidebarPanel ? 'text-foreground' : 'text-foreground-subtle'}`}
          >
            <PanelLeft size={15} />
          </button>
          <button
            onClick={() => setTerminalOpen((v) => !v)}
            title="Toggle Bottom Panel (Ctrl+`)"
            className={`p-1.5 rounded hover:bg-surface-hover ${terminalOpen ? 'text-foreground' : 'text-foreground-subtle'}`}
          >
            <PanelBottom size={15} />
          </button>
          <button
            onClick={() => setAgentSidebarOpen((v) => !v)}
            title="Toggle Agent Sidebar"
            className={`p-1.5 rounded hover:bg-surface-hover ${agentSidebarOpen ? 'text-brand' : 'text-foreground-subtle'}`}
          >
            <PanelRight size={15} />
          </button>
        </div>
      </div>

      {/* Main IDE layout */}
      <div className="flex flex-1 min-h-0">
        <ActivityBar
          activePanel={activeSidebarPanel}
          onPanelChange={setActiveSidebarPanel}
          onToggleAgent={() => setAgentSidebarOpen((v) => !v)}
          onOpenSettings={() => setSettingsOpen(true)}
          agentOpen={agentSidebarOpen}
          badges={{ lifecycle: pendingApprovals }}
        />

        {activeSidebarPanel && (
          <>
            <div style={{ width: `${leftWidth}px` }} className="shrink-0 h-full min-h-0">
              <Sidebar
                panel={activeSidebarPanel}
                workspaceRoot={workspaceRoot || undefined}
                workspaceName={workspaceName}
                activeFilePath={activeTab?.path}
                activeFileContent={activeTab?.content}
                activeFileLanguage={activeTab?.language}
                onOpenFile={(path) => void openFile(path)}
                onOpenFolder={() => void handleOpenFolder()}
              />
            </div>
            <div
              onMouseDown={startDragLeft}
              className="w-1 cursor-col-resize hover:bg-brand/60 active:bg-brand transition-colors shrink-0"
              title="Drag to resize sidebar"
            />
          </>
        )}

        <div className="flex flex-col flex-1 min-w-0 min-h-0">
          <EditorArea
            tabs={tabs}
            activeTabId={activeTabId}
            fontSize={settings.fontSize}
            workspaceName={workspaceName}
            workspaceRoot={workspaceRoot || undefined}
            onSelectTab={setActiveTabId}
            onCloseTab={closeTab}
            onChangeContent={changeTabContent}
            onSaveTab={(id) => void saveTab(id)}
            onDiagnosticsChange={handleDiagnosticsChange}
          />
          {terminalOpen && (
            <>
              <div
                onMouseDown={startDragBottom}
                className="h-1 cursor-row-resize hover:bg-brand/60 active:bg-brand transition-colors shrink-0"
                title="Drag to resize bottom panel"
              />
              <div style={{ height: `${bottomHeight}px` }} className="shrink-0 min-h-0">
                <Terminal
                  onClose={() => setTerminalOpen(false)}
                  workspaceRoot={workspaceRoot || undefined}
                  problems={allProblems}
                />
              </div>
            </>
          )}
        </div>

        {agentSidebarOpen && (
          <>
            <div
              onMouseDown={startDragRight}
              className="w-1 cursor-col-resize hover:bg-brand/60 active:bg-brand transition-colors shrink-0"
              title="Drag to resize agent panel"
            />
            <div style={{ width: `${rightWidth}px` }} className="shrink-0 h-full min-h-0">
              <AgentSidebar
                onClose={() => setAgentSidebarOpen(false)}
                onOpenSettings={() => setSettingsOpen(true)}
                settings={settings}
                workspaceRoot={workspaceRoot || undefined}
                activeFilePath={activeTab?.path}
                onFileApplied={(filePath, content) => {
                  setTabs((prev) => {
                    const exists = prev.some((t) => t.path === filePath);
                    if (exists) {
                      return prev.map((t) =>
                        t.path === filePath ? { ...t, content, dirty: false } : t,
                      );
                    }
                    const label = filePath.split('/').pop() ?? filePath;
                    return [
                      ...prev,
                      { id: filePath, label, path: filePath, language: guessLanguage(filePath), content, dirty: false },
                    ];
                  });
                  setActiveTabId(filePath);
                }}
              />
            </div>
          </>
        )}
      </div>

      <StatusBar
        onToggleTerminal={() => setTerminalOpen((v) => !v)}
        problemCount={allProblems.length}
        language={activeTab?.language ?? 'TypeScript'}
        workspaceName={workspaceName}
      />

      {/* Open Folder modal (web fallback when not in Electron) */}
      {openFolderModal && (
        <div
          className="fixed inset-0 bg-black/40 flex items-start justify-center pt-14 z-50"
          onClick={() => setOpenFolderModal(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = folderInput.trim();
              if (trimmed) {
                setWorkspaceRoot(trimmed);
                setWorkspaceName(trimmed.split(/[\\/]/).filter(Boolean).pop() ?? trimmed);
                setTabs([]);
                setActiveTabId('');
              }
              setOpenFolderModal(false);
            }}
            className="w-full max-w-lg bg-popover border border-popover-border rounded-lg shadow-2xl p-3 flex flex-col gap-2"
          >
            <span className="text-ui-xs font-semibold text-foreground">Open Workspace Folder</span>
            <input
              autoFocus
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="Absolute path to project folder…"
              className="w-full bg-input border border-input-border-focused rounded px-3 py-1.5 text-ui-sm text-foreground outline-none"
            />
          </form>
        </div>
      )}

      {/* Quick Open modal (Ctrl+P) */}
      {quickOpenVisible && (
        <div
          className="fixed inset-0 bg-black/40 flex items-start justify-center pt-14 z-50"
          onClick={() => setQuickOpenVisible(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (quickOpenPath.trim()) {
                void openFile(quickOpenPath.trim());
                setQuickOpenPath('');
                setQuickOpenVisible(false);
              }
            }}
            className="w-full max-w-lg bg-popover border border-popover-border rounded-lg shadow-2xl p-2"
          >
            <input
              autoFocus
              type="text"
              value={quickOpenPath}
              onChange={(e) => setQuickOpenPath(e.target.value)}
              placeholder="Enter relative path (e.g. lord-ide/package.json or README.md) and press Enter…"
              className="w-full bg-input border border-input-border-focused rounded px-3 py-1.5 text-ui-sm text-foreground outline-none"
            />
          </form>
        </div>
      )}

      {/* Command Palette modal (Ctrl+Shift+P) */}
      {commandPaletteOpen && (
        <div
          className="fixed inset-0 bg-black/40 flex items-start justify-center pt-14 z-50"
          onClick={() => setCommandPaletteOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-popover border border-popover-border rounded-lg shadow-2xl p-2 flex flex-col gap-1"
          >
            <input
              autoFocus
              type="text"
              value={commandQuery}
              onChange={(e) => setCommandQuery(e.target.value)}
              placeholder="> Type a command…"
              className="w-full bg-input border border-input-border-focused rounded px-3 py-1.5 text-ui-sm text-foreground outline-none"
            />
            <div className="max-h-64 overflow-y-auto flex flex-col">
              {[
                { label: 'View: Toggle Primary Sidebar', run: () => setActiveSidebarPanel((p) => (p ? null : 'explorer')) },
                { label: 'View: Toggle Agent Sidebar', run: () => setAgentSidebarOpen((v) => !v) },
                { label: 'View: Toggle Integrated Terminal', run: () => setTerminalOpen((v) => !v) },
                { label: 'View: Open DevOps Command Center', run: () => setActiveSidebarPanel('devops') },
                { label: 'View: Open Testing Fortress (Selenium / Playwright)', run: () => setActiveSidebarPanel('testing') },
                { label: 'View: Open Heretic Model Lab', run: () => setActiveSidebarPanel('heretic') },
                { label: 'View: Open Data Science Suite', run: () => setActiveSidebarPanel('data-science') },
                { label: 'View: Open Lifecycle Runs', run: () => setActiveSidebarPanel('lifecycle') },
                { label: 'View: Open Debug (DAP)', run: () => setActiveSidebarPanel('debug') },
                { label: 'Git: Open Source Control', run: () => setActiveSidebarPanel('git') },
                { label: 'Preferences: Open Settings & BYOA', run: () => setSettingsOpen(true) },
              ]
                .filter((c) => c.label.toLowerCase().includes(commandQuery.trim().toLowerCase()))
                .map((cmd) => (
                  <button
                    key={cmd.label}
                    onClick={() => {
                      cmd.run();
                      setCommandPaletteOpen(false);
                      setCommandQuery('');
                    }}
                    className="text-left px-3 py-1.5 rounded text-ui-sm text-foreground hover:bg-menu-hover"
                  >
                    {cmd.label}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={setSettings}
      />
    </div>
  );
}
