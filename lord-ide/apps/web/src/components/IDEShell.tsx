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
import { GuidedWorkflowBanner, type GuidedWorkflowState } from './GuidedWorkflowBanner';
import { sessionTelemetry } from '@/lib/telemetry';

const SESSION_STORAGE_KEY = 'lord.ide.session.v1';
const MAX_RECOVERABLE_TABS = 20;
const MAX_RECOVERY_BYTES = 12 * 1024 * 1024;
const GUIDED_SAMPLE_FILES = new Set([
  'examples/lord-api/src/server.js',
  'lord-ide/examples/lord-api/src/server.js',
]);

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

interface SavedIdeSession {
  workspaceRoot?: string;
  workspaceName?: string;
  tabs: EditorTab[];
  activeTabId?: string;
  activeSidebarPanel?: SidebarPanel;
  terminalOpen?: boolean;
  agentSidebarOpen?: boolean;
  workflowRunId?: string | null;
  workflowStep?: number;
  workflowSampleFile?: string | null;
  workflowEditApplied?: boolean;
  workflowDiffReviewed?: boolean;
  workflowChecksPassed?: boolean;
  workflowCheckSummary?: string;
  workflowDeployPlanSummary?: string;
  savedAt?: number;
}

const VALID_SIDEBAR_PANELS: readonly SidebarPanel[] = [
  null, 'explorer', 'search', 'git', 'extensions', 'devops', 'testing',
  'heretic', 'outline', 'data-science', 'lifecycle', 'debug',
];

function parseSavedIdeSession(value: unknown): SavedIdeSession | null {
  if (!value || typeof value !== 'object') return null;
  const saved = value as Partial<SavedIdeSession>;
  if (!Array.isArray(saved.tabs) || saved.tabs.length > MAX_RECOVERABLE_TABS) return null;
  let bytes = 0;
  const tabs: EditorTab[] = [];
  for (const candidate of saved.tabs) {
    if (!candidate || typeof candidate !== 'object') return null;
    const tab = candidate as Partial<EditorTab>;
    if (
      typeof tab.id !== 'string' || typeof tab.label !== 'string' ||
      typeof tab.language !== 'string' || typeof tab.content !== 'string' ||
      typeof tab.dirty !== 'boolean' || (tab.path !== undefined && typeof tab.path !== 'string')
    ) return null;
    bytes += new TextEncoder().encode(tab.content).byteLength;
    if (bytes > MAX_RECOVERY_BYTES) return null;
    tabs.push({
      id: tab.id.slice(0, 1024),
      label: tab.label.slice(0, 512),
      ...(typeof tab.path === 'string' ? { path: tab.path.slice(0, 4096) } : {}),
      language: tab.language.slice(0, 128),
      content: tab.content,
      dirty: tab.dirty,
      ...(typeof tab.mtimeMs === 'number' && Number.isFinite(tab.mtimeMs) ? { mtimeMs: tab.mtimeMs } : {}),
    });
  }
  return {
    tabs,
    ...(typeof saved.workspaceRoot === 'string' ? { workspaceRoot: saved.workspaceRoot.slice(0, 4096) } : {}),
    ...(typeof saved.workspaceName === 'string' ? { workspaceName: saved.workspaceName.slice(0, 512) } : {}),
    ...(typeof saved.activeTabId === 'string' ? { activeTabId: saved.activeTabId.slice(0, 1024) } : {}),
    ...(VALID_SIDEBAR_PANELS.includes(saved.activeSidebarPanel as SidebarPanel)
      ? { activeSidebarPanel: saved.activeSidebarPanel }
      : {}),
    ...(typeof saved.terminalOpen === 'boolean' ? { terminalOpen: saved.terminalOpen } : {}),
    ...(typeof saved.agentSidebarOpen === 'boolean' ? { agentSidebarOpen: saved.agentSidebarOpen } : {}),
    ...(typeof saved.workflowRunId === 'string' || saved.workflowRunId === null
      ? { workflowRunId: saved.workflowRunId }
      : {}),
    ...(typeof saved.workflowStep === 'number' && Number.isInteger(saved.workflowStep)
      ? { workflowStep: Math.max(0, Math.min(5, saved.workflowStep)) }
      : {}),
    ...(typeof saved.workflowSampleFile === 'string' && GUIDED_SAMPLE_FILES.has(saved.workflowSampleFile.replace(/\\/g, '/'))
      ? { workflowSampleFile: saved.workflowSampleFile.replace(/\\/g, '/') }
      : {}),
    ...(typeof saved.workflowEditApplied === 'boolean' ? { workflowEditApplied: saved.workflowEditApplied } : {}),
    ...(typeof saved.workflowDiffReviewed === 'boolean' ? { workflowDiffReviewed: saved.workflowDiffReviewed } : {}),
    ...(typeof saved.workflowChecksPassed === 'boolean' ? { workflowChecksPassed: saved.workflowChecksPassed } : {}),
    ...(typeof saved.workflowCheckSummary === 'string' ? { workflowCheckSummary: saved.workflowCheckSummary.slice(0, 2_000) } : {}),
    ...(typeof saved.workflowDeployPlanSummary === 'string' ? { workflowDeployPlanSummary: saved.workflowDeployPlanSummary.slice(0, 4_000) } : {}),
    ...(typeof saved.savedAt === 'number' && Number.isFinite(saved.savedAt) ? { savedAt: saved.savedAt } : {}),
  };
}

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
  const [recoveryNotice, setRecoveryNotice] = useState<string>('');
  const [sessionRestored, setSessionRestored] = useState(false);
  const [pendingCloseTabId, setPendingCloseTabId] = useState<string | null>(null);
  const [workflowSampleFile, setWorkflowSampleFile] = useState<string | null>(null);
  const [workflowPrompt, setWorkflowPrompt] = useState('');
  const [workflow, setWorkflow] = useState<GuidedWorkflowState>({
    open: true,
    step: 0,
    runId: null,
    busy: false,
    error: '',
    checkSummary: '',
    deployPlanSummary: '',
    editApplied: false,
    diffReviewPending: false,
    diffReviewed: false,
    checksPassed: false,
  });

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
      return true;
    }
    try {
      const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
      const res = await fetch(`/api/files?file=${encodeURIComponent(filePath)}${rootQs}`);
      const data = (await res.json()) as {
        ok: boolean;
        path?: string;
        language?: string;
        content?: string;
        mtimeMs?: number;
      };
      if (!data.ok || typeof data.content !== 'string') return false;
      const label = filePath.split('/').pop() ?? filePath;
      const newTab: EditorTab = {
        id: filePath,
        label,
        path: filePath,
        language: data.language ?? 'plaintext',
        content: data.content,
        dirty: false,
        ...(typeof data.mtimeMs === 'number' ? { mtimeMs: data.mtimeMs } : {}),
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.id);
      return true;
    } catch (err) {
      sessionTelemetry.recordError('openFile', err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [tabs, workspaceRoot]);

  const saveTab = useCallback(async (id: string, force = false) => {
    const tab = tabs.find((t) => t.id === id);
    if (!tab?.path) return;
    const t0 = performance.now();
    try {
      const res = await fetch('/api/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file: tab.path,
          content: tab.content,
          ...(typeof tab.mtimeMs === 'number' && !force ? { expectedMtimeMs: tab.mtimeMs } : {}),
          ...(force ? { force: true } : {}),
          ...(workspaceRoot ? { root: workspaceRoot } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        conflict?: boolean;
        currentMtimeMs?: number;
        diskContent?: string;
        mtimeMs?: number;
        error?: string;
      };
      sessionTelemetry.recordAction('saveFile', performance.now() - t0);
      if (res.status === 409 && data.conflict) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === id
              ? {
                  ...t,
                  externalConflict: {
                    currentMtimeMs: data.currentMtimeMs ?? Date.now(),
                    diskContent: data.diskContent ?? '',
                  },
                }
              : t,
          ),
        );
        return;
      }
      if (!data.ok) {
        sessionTelemetry.recordError('saveFile', data.error ?? 'Save failed');
        return;
      }
      setTabs((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                dirty: false,
                externalConflict: undefined,
                ...(typeof data.mtimeMs === 'number' ? { mtimeMs: data.mtimeMs } : {}),
              }
            : t,
        ),
      );
    } catch (err) {
      sessionTelemetry.recordError('saveFile', err instanceof Error ? err.message : String(err));
    }
  }, [tabs, workspaceRoot]);

  const reloadTabFromDisk = useCallback(async (id: string) => {
    const tab = tabs.find((t) => t.id === id);
    if (!tab?.path) return;
    const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
    const res = await fetch(`/api/files?file=${encodeURIComponent(tab.path)}${rootQs}`);
    const data = (await res.json()) as { ok?: boolean; content?: string; mtimeMs?: number };
    if (data.ok && typeof data.content === 'string') {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                content: data.content!,
                dirty: false,
                externalConflict: undefined,
                ...(typeof data.mtimeMs === 'number' ? { mtimeMs: data.mtimeMs } : {}),
              }
            : t,
        ),
      );
    }
  }, [tabs, workspaceRoot]);

  const forceCloseTab = useCallback((id: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        setActiveTabId(next[next.length - 1]?.id ?? '');
      }
      return next;
    });
    setPendingCloseTabId(null);
  }, [activeTabId]);

  const closeTab = (id: string) => {
    const tab = tabs.find((t) => t.id === id);
    if (tab?.dirty) {
      setPendingCloseTabId(id);
      return;
    }
    forceCloseTab(id);
  };

  const changeTabContent = (id: string, value: string) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, content: value, dirty: true } : t)));
  };

  // Startup telemetry & session recovery
  useEffect(() => {
    sessionTelemetry.recordStartup(performance.now());
    let cancelled = false;
    const restoreSession = async () => {
      let desktopSaved: SavedIdeSession | null = null;
      let rendererSaved: SavedIdeSession | null = null;
      const lordApi = (window as unknown as { lord?: { sessionLoad?: () => Promise<unknown> } }).lord;
      if (lordApi?.sessionLoad) {
        try {
          desktopSaved = parseSavedIdeSession(await lordApi.sessionLoad());
        } catch {
          // The renderer copy remains available if desktop recovery is unavailable.
        }
      }
      try {
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        rendererSaved = raw ? parseSavedIdeSession(JSON.parse(raw)) : null;
      } catch {
        rendererSaved = null;
      }
      const saved = desktopSaved && rendererSaved
        ? (desktopSaved.savedAt ?? 0) >= (rendererSaved.savedAt ?? 0) ? desktopSaved : rendererSaved
        : desktopSaved ?? rendererSaved;
      if (cancelled) return;
      if (!saved) {
        setSessionRestored(true);
        return;
      }
      if (saved.tabs.length > 0) setTabs(saved.tabs);
      if (saved.activeTabId) setActiveTabId(saved.activeTabId);
      if (saved.workspaceRoot) setWorkspaceRoot(saved.workspaceRoot);
      if (saved.workspaceName) setWorkspaceName(saved.workspaceName);
      if (saved.activeSidebarPanel !== undefined) setActiveSidebarPanel(saved.activeSidebarPanel);
      if (typeof saved.terminalOpen === 'boolean') setTerminalOpen(saved.terminalOpen);
      if (typeof saved.agentSidebarOpen === 'boolean') setAgentSidebarOpen(saved.agentSidebarOpen);
      if (typeof saved.workflowSampleFile === 'string') setWorkflowSampleFile(saved.workflowSampleFile);
      setWorkflow((w) => ({
        ...w,
        runId: saved.workflowRunId ?? null,
        step: saved.workflowStep ?? 0,
        editApplied: saved.workflowEditApplied ?? false,
        diffReviewed: saved.workflowDiffReviewed ?? false,
        checksPassed: saved.workflowChecksPassed ?? false,
        checkSummary: saved.workflowCheckSummary ?? '',
        deployPlanSummary: saved.workflowDeployPlanSummary ?? '',
      }));
      const dirtyCount = saved.tabs.filter((t) => t.dirty).length;
      if (dirtyCount > 0) {
        const msg = `Restored ${dirtyCount} unsaved draft(s) from your previous session.`;
        setRecoveryNotice(msg);
        sessionTelemetry.recordRecovery(msg);
      }
      setSessionRestored(true);
    };
    void restoreSession();
    return () => { cancelled = true; };
  }, []);

  // Persist session state for crash/restart recovery
  useEffect(() => {
    if (!sessionRestored) return;
    const payload = {
      workspaceRoot,
      workspaceName,
      tabs: tabs.slice(0, MAX_RECOVERABLE_TABS),
      activeTabId,
      activeSidebarPanel,
      terminalOpen,
      agentSidebarOpen,
      workflowRunId: workflow.runId,
      workflowStep: workflow.step,
      workflowSampleFile,
      workflowEditApplied: workflow.editApplied,
      workflowDiffReviewed: workflow.diffReviewed,
      workflowChecksPassed: workflow.checksPassed,
      workflowCheckSummary: workflow.checkSummary,
      workflowDeployPlanSummary: workflow.deployPlanSummary,
      savedAt: Date.now(),
    };
    const persist = () => {
      try {
        const serialized = JSON.stringify(payload);
        if (new TextEncoder().encode(serialized).byteLength <= MAX_RECOVERY_BYTES) {
          localStorage.setItem(SESSION_STORAGE_KEY, serialized);
          const lordApi = (window as unknown as { lord?: { sessionSave?: (value: unknown) => Promise<{ ok: boolean }> } }).lord;
          void lordApi?.sessionSave?.(payload).catch(() => undefined);
        }
      } catch {
        // ignore quota errors
      }
    };
    const timer = setTimeout(persist, 150);
    window.addEventListener('pagehide', persist);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', persist);
    };
  }, [sessionRestored, workspaceRoot, workspaceName, tabs, activeTabId, activeSidebarPanel, terminalOpen, agentSidebarOpen, workflow.runId, workflow.step, workflow.editApplied, workflow.diffReviewed, workflow.checksPassed, workflow.checkSummary, workflow.deployPlanSummary, workflowSampleFile]);

  // Warn before unload if there are unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (tabs.some((t) => t.dirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [tabs]);

  // Detect external file modifications on window focus
  useEffect(() => {
    const checkActiveFile = async () => {
      const active = tabs.find((t) => t.id === activeTabId);
      if (!active?.path || typeof active.mtimeMs !== 'number') return;
      try {
        const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
        const res = await fetch(`/api/files?stat=1&file=${encodeURIComponent(active.path)}${rootQs}`);
        const data = (await res.json()) as { ok?: boolean; mtimeMs?: number };
        if (!data.ok || typeof data.mtimeMs !== 'number') return;
        if (Math.abs(data.mtimeMs - active.mtimeMs) > 1) {
          if (!active.dirty) {
            await reloadTabFromDisk(active.id);
          } else {
            const fullRes = await fetch(`/api/files?file=${encodeURIComponent(active.path)}${rootQs}`);
            const fullData = (await fullRes.json()) as { ok?: boolean; content?: string };
            setTabs((prev) =>
              prev.map((t) =>
                t.id === active.id
                  ? {
                      ...t,
                      externalConflict: {
                        currentMtimeMs: data.mtimeMs!,
                        diskContent: fullData.content ?? '',
                      },
                    }
                  : t,
              ),
            );
          }
        }
      } catch {
        // ignore stat errors
      }
    };
    const onFocus = () => void checkActiveFile();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [tabs, activeTabId, workspaceRoot, reloadTabFromDisk]);

  // Guided First-Run Workflow handlers
  const handleStartSampleService = useCallback(async () => {
    setWorkflow((w) => ({ ...w, busy: true, error: '' }));
    const t0 = performance.now();
    try {
      const nestedSamplePath = 'lord-ide/examples/lord-api/src/server.js';
      const localSamplePath = 'examples/lord-api/src/server.js';
      const workspaceIsIdeRoot = /(?:^|[\\/])lord-ide[\\/]?$/.test(workspaceRoot);
      const candidates = workspaceIsIdeRoot
        ? [localSamplePath, nestedSamplePath]
        : [nestedSamplePath, localSamplePath];
      let sampleFile: string | null = null;
      for (const candidate of candidates) {
        if (await openFile(candidate)) {
          sampleFile = candidate;
          break;
        }
      }
      if (!sampleFile) throw new Error(`Could not open the sample service. Checked: ${candidates.join(', ')}`);
      const sampleRoot = sampleFile.replace(/\/src\/server\.js$/, '');
      const res = await fetch('/api/lifecycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          goal: 'Guided workflow: update sample service, check, and preview deploy plan',
          runType: 'local-change',
          actor: 'developer',
          ...(workspaceRoot ? { root: workspaceRoot } : {}),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; run?: { id: string }; error?: string };
      if (!res.ok || !data.ok || !data.run) throw new Error(data.error ?? 'Failed to create lifecycle run');
      sessionTelemetry.recordAction('guidedWorkflow.start', performance.now() - t0);
      setWorkflowSampleFile(sampleFile);
      setWorkflowPrompt('');
      setWorkflow((w) => ({
        ...w,
        busy: false,
        step: 1,
        runId: data.run!.id,
        editApplied: false,
        diffReviewPending: false,
        diffReviewed: false,
        checksPassed: false,
        checkSummary: '',
        deployPlanSummary: '',
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sessionTelemetry.recordError('guidedWorkflow.start', msg);
      setWorkflow((w) => ({ ...w, busy: false, error: msg }));
    }
  }, [openFile, workspaceRoot]);

  const handleAskAgentEdit = useCallback(() => {
    if (!workflow.runId || !workflowSampleFile) {
      setWorkflow((w) => ({ ...w, error: 'Open the sample service first.' }));
      return;
    }
    setAgentSidebarOpen(true);
    setWorkflowPrompt(
      `Please propose one small, useful improvement to ${workflowSampleFile}. Keep the change scoped to this file, explain the behavior change, and return a reviewable proposed edit. Do not claim tests or deployments were run.`,
    );
    setWorkflow((w) => ({ ...w, error: '' }));
  }, [workflow.runId, workflowSampleFile]);

  const handleGuidedFileApplied = useCallback(async (filePath: string, content: string) => {
    setTabs((prev) => {
      const exists = prev.some((t) => t.path === filePath);
      if (exists) return prev.map((t) => t.path === filePath ? { ...t, content, dirty: false } : t);
      const label = filePath.split('/').pop() ?? filePath;
      return [...prev, { id: filePath, label, path: filePath, language: guessLanguage(filePath), content, dirty: false }];
    });
    setActiveTabId(filePath);
    if (!workflow.runId || filePath.replace(/\\/g, '/') !== workflowSampleFile) return;

    setWorkflow((w) => ({ ...w, busy: true, error: '' }));
    try {
      const res = await fetch('/api/lifecycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'captureChange',
          runId: workflow.runId,
          summary: `Applied reviewed agent edit to ${filePath}`,
          ...(workspaceRoot ? { root: workspaceRoot } : {}),
        }),
      });
      const data = await res.json() as {
        ok?: boolean;
        error?: string;
        run?: { change?: { diffs?: Array<{ path: string; status: string }> } };
      };
      const hasTargetDiff = data.run?.change?.diffs?.some((diff) =>
        diff.path.replace(/\\/g, '/') === workflowSampleFile,
      );
      if (!res.ok || !data.ok || !hasTargetDiff) {
        throw new Error(data.error ?? `No Git change evidence was recorded for ${workflowSampleFile}`);
      }
      setWorkflow((w) => ({ ...w, busy: false, editApplied: true, step: 2 }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setWorkflow((w) => ({ ...w, busy: false, error: `The edit was applied, but change evidence could not be recorded: ${msg}` }));
    }
  }, [workflow.runId, workflowSampleFile, workspaceRoot]);

  const handleReviewDiff = useCallback(() => {
    setActiveSidebarPanel('git');
    setWorkflow((w) => ({ ...w, diffReviewPending: true, error: '' }));
  }, []);

  const handleConfirmDiffReview = useCallback(() => {
    setWorkflow((w) => ({ ...w, diffReviewPending: false, diffReviewed: true, step: 3, error: '' }));
  }, []);

  const handleRunWorkflowChecks = useCallback(async () => {
    if (!workflow.runId || !workflowSampleFile || !workflow.diffReviewed) {
      setWorkflow((w) => ({ ...w, error: 'Review the sample service diff before running checks.' }));
      return;
    }
    setWorkflow((w) => ({ ...w, busy: true, error: '', checkSummary: '' }));
    setActiveSidebarPanel('lifecycle');
    try {
      const checkRes = await fetch('/api/lifecycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'runCheck',
          runId: workflow.runId,
          name: 'Sample service test suite',
          kind: 'test',
          toolId: 'runner.exec',
          input: {
            command: 'node',
            args: ['--test'],
            cwd: workflowSampleFile?.replace(/\/src\/server\.js$/, ''),
          },
          ...(workspaceRoot ? { root: workspaceRoot } : {}),
        }),
      });
      const data = (await checkRes.json()) as {
        ok?: boolean;
        check?: { resultStatus: string; exitCode?: number; outputSummary?: string };
        error?: string;
      };
      if (!checkRes.ok || !data.ok || !data.check) throw new Error(data.error ?? 'Check failed');
      if (data.check.resultStatus !== 'passed') {
        sessionTelemetry.recordFailedRun(workflow.runId, `Check exited with ${data.check.exitCode}`);
      }
      setWorkflow((w) => ({
        ...w,
        busy: false,
        ...(data.check!.resultStatus === 'passed' ? { step: 4, checksPassed: true } : { checksPassed: false }),
        checkSummary: `Check result: ${data.check!.resultStatus} (recorded in ${workflow.runId})`,
        ...(data.check!.resultStatus === 'passed' ? {} : { error: `The sample test suite failed (exit ${data.check!.exitCode ?? 'unknown'}). Review the recorded output before continuing.` }),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sessionTelemetry.recordError('guidedWorkflow.checks', msg);
      setWorkflow((w) => ({ ...w, busy: false, error: msg }));
    }
  }, [workflow.runId, workflowSampleFile, workspaceRoot]);

  const handleInspectDeployPlan = useCallback(async () => {
    if (!workflow.runId || !workflowSampleFile || !workflow.checksPassed) {
      setWorkflow((w) => ({ ...w, error: 'Complete the sample edit and checks before inspecting deployment readiness.' }));
      return;
    }
    setWorkflow((w) => ({ ...w, busy: true, error: '' }));
    try {
      const sampleRoot = workflowSampleFile.replace(/\/src\/server\.js$/, '');
      const terraformCwd = `${sampleRoot}/terraform/staging`;
      const initRes = await fetch('/api/lifecycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'runCheck',
          runId: workflow.runId,
          name: 'Initialize provider-free staging plan',
          kind: 'plan',
          toolId: 'terraform.init',
          input: { cwd: terraformCwd },
          ...(workspaceRoot ? { root: workspaceRoot } : {}),
        }),
      });
      const initData = await initRes.json() as {
        ok?: boolean;
        check?: { resultStatus: string; error?: string };
        error?: string;
      };
      if (!initRes.ok || !initData.ok || initData.check?.resultStatus !== 'passed') {
        throw new Error(initData.check?.error ?? initData.error ?? 'Terraform/OpenTofu init did not pass');
      }

      const planRes = await fetch('/api/lifecycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'runCheck',
          runId: workflow.runId,
          name: 'Staging infrastructure plan',
          kind: 'plan',
          toolId: 'terraform.plan',
          input: { cwd: terraformCwd },
          ...(workspaceRoot ? { root: workspaceRoot } : {}),
        }),
      });
      const planData = await planRes.json() as {
        ok?: boolean;
        check?: { resultStatus: string; outputSummary?: string; error?: string };
        error?: string;
      };
      if (!planRes.ok || !planData.ok || planData.check?.resultStatus !== 'passed') {
        throw new Error(planData.check?.error ?? planData.error ?? 'Terraform/OpenTofu plan did not pass');
      }

      const recRes = await fetch('/api/lifecycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'recommend',
          runId: workflow.runId,
          files: [workflowSampleFile, `${sampleRoot}/docker-compose.yml`, `${terraformCwd}/main.tf`],
          ...(workspaceRoot ? { root: workspaceRoot } : {}),
        }),
      });
      const data = (await recRes.json()) as {
        ok?: boolean;
        analysis?: { recommendations?: Array<{ title: string; toolId: string }> };
        error?: string;
      };
      if (!recRes.ok || !data.ok) throw new Error(data.error ?? 'Failed to build deploy readiness recommendations');
      const recs = data.analysis?.recommendations ?? [];
      const summary = [
        `Terraform plan passed: ${planData.check.outputSummary ?? 'plan evidence recorded in the lifecycle run'}.`,
        recs.length > 0
          ? `Graph recommendations: ${recs.map((r) => `${r.title} (${r.toolId})`).join(' · ')}.`
          : 'No additional graph recommendations were found.',
        'No infrastructure was applied; remote mutations still require a separately approved action.',
      ].join(' ');
      setWorkflow((w) => ({ ...w, busy: false, step: 5, deployPlanSummary: summary }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setWorkflow((w) => ({ ...w, busy: false, error: msg }));
    }
  }, [workflow.runId, workflowSampleFile, workspaceRoot]);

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
          {recoveryNotice && (
            <div className="px-3 py-1 bg-brand/15 border-b border-brand/30 text-ui-xs text-foreground flex items-center justify-between shrink-0">
              <span>{recoveryNotice}</span>
              <button onClick={() => setRecoveryNotice('')} className="text-foreground-subtle hover:text-foreground">
                Dismiss
              </button>
            </div>
          )}
          {pendingCloseTabId && (
            <div
              className="px-3 py-1.5 bg-warning/15 border-b border-warning/40 text-ui-xs flex items-center justify-between gap-2 shrink-0"
              data-testid="unsaved-close-prompt"
            >
              <span className="text-foreground font-medium">
                Save changes to <span className="font-mono">{tabs.find((t) => t.id === pendingCloseTabId)?.label}</span> before closing?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={async () => {
                    const id = pendingCloseTabId;
                    await saveTab(id);
                    forceCloseTab(id);
                  }}
                  className="px-2 py-0.5 rounded bg-primary text-primary-foreground font-medium"
                >
                  Save & Close
                </button>
                <button
                  onClick={() => forceCloseTab(pendingCloseTabId)}
                  className="px-2 py-0.5 rounded bg-danger/20 text-danger font-medium"
                >
                  Discard
                </button>
                <button
                  onClick={() => setPendingCloseTabId(null)}
                  className="px-2 py-0.5 rounded border border-border text-foreground"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <GuidedWorkflowBanner
            state={workflow}
            onStartSampleService={handleStartSampleService}
            onAskAgentEdit={handleAskAgentEdit}
            onReviewDiff={handleReviewDiff}
            onConfirmDiffReview={handleConfirmDiffReview}
            onRunChecks={handleRunWorkflowChecks}
            onInspectDeployPlan={handleInspectDeployPlan}
            onDismiss={() => setWorkflow((w) => ({ ...w, open: false }))}
          />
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
            onReloadFromDisk={(id) => void reloadTabFromDisk(id)}
            onForceOverwrite={(id) => void saveTab(id, true)}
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
                initialPrompt={workflowPrompt}
                onFileApplied={(filePath, content) => void handleGuidedFileApplied(filePath, content)}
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
                { label: 'Workflow: Open First-Run Sample Service Walkthrough', run: () => setWorkflow((w) => ({ ...w, open: true })) },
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
