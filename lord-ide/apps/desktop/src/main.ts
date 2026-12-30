// LORD IDE — Electron Main Process
// Hosts the agent runtime, MCP hub and shell command execution in the main
// process and exposes them to the renderer over a typed IPC bridge.

import { app, BrowserWindow, ipcMain, shell, Menu, dialog } from 'electron';
import { createServer, type Server } from 'http';
import { spawn } from 'child_process';
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { autoUpdater } from 'electron-updater';
import {
  AgentRuntime,
  executeHereticAction,
  type HereticActionRequest,
} from '@lord/agent-runtime';
import { executeDevOpsAction, type DevOpsActionRequest } from '@lord/devops';
import { validateTerminalCommand, validateWorkspaceRoot } from '@lord/core';
import {
  PlaywrightRunner,
  runCommand,
  runSeleniumSuite,
  SeleniumGridClient,
  TestcontainersRunner,
} from '@lord/testing';
import { homedir } from 'os';

const isDev = process.env.NODE_ENV === 'development';
const isMac = process.platform === 'darwin';
// The GPUI native editor is an experimental perf surface, not a product UI.
// The Electron + Next.js + Monaco shell is the single product interface;
// the Rust engine (lord-zed-core) remains the shared service layer.
const nativeEditorEnabled =
  isDev || process.env['LORD_ENABLE_NATIVE_EDITOR'] === '1';

let mainWindow: BrowserWindow | null = null;
let runtime: AgentRuntime | null = null;
let embeddedServer: Server | null = null;
let activeWorkspaceRoot: string = process.cwd();
let rendererServiceUrl: string | null = isDev ? 'http://127.0.0.1:3000' : null;
const appLaunchAt = Date.now();
let readyToShowMs: number | null = null;
let rendererCrashes = 0;

async function startEmbeddedRendererServer(rendererDir: string): Promise<string> {
  const nextModulePath = require.resolve('next', { paths: [rendererDir, process.cwd()] });
  const nextFactory = require(nextModulePath) as (opts: {
    dev: boolean;
    dir: string;
    hostname: string;
    port: number;
  }) => {
    prepare: () => Promise<void>;
    getRequestHandler: () => (req: unknown, res: unknown) => Promise<void>;
  };

  const nextApp = nextFactory({ dev: false, dir: rendererDir, hostname: '127.0.0.1', port: 0 });
  await nextApp.prepare();
  const handle = nextApp.getRequestHandler();

  return new Promise((resolveUrl, rejectUrl) => {
    const server = createServer((req, res) => {
      void handle(req, res);
    });
    server.on('error', rejectUrl);
    server.listen(0, '127.0.0.1', () => {
      embeddedServer = server;
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      const url = `http://127.0.0.1:${port}`;
      rendererServiceUrl = url;
      resolveUrl(url);
    });
  });
}

function getRuntime(): AgentRuntime {
  if (!runtime) {
    runtime = new AgentRuntime();
  }
  return runtime;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    backgroundColor: '#0d0d0d',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: join(__dirname, 'preload.js'),
      spellcheck: false,
    },
  });

  // Load the IDE renderer (embedded Next.js server in production so /api/* routes work standalone)
  if (isDev) {
    void mainWindow.loadURL('http://localhost:3000');
  } else {
    const rendererDir = join(__dirname, '../renderer');
    if (existsSync(join(rendererDir, '.next'))) {
      startEmbeddedRendererServer(rendererDir)
        .then((url) => mainWindow?.loadURL(url))
        .catch(() => mainWindow?.loadFile(join(rendererDir, 'index.html')));
    } else {
      void mainWindow.loadFile(join(rendererDir, 'index.html'));
    }
  }

  mainWindow.once('ready-to-show', () => {
    readyToShowMs = Date.now() - appLaunchAt;
    mainWindow?.show();
    mainWindow?.focus();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    rendererCrashes += 1;
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.reload();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Open external links in the system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

function buildApplicationMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    { role: 'fileMenu' as const },
    { role: 'editMenu' as const },
    {
      label: 'View',
      submenu: [
        ...(nativeEditorEnabled
          ? [
              {
                label: 'Open Native Editor (Experimental)',
                accelerator: 'CmdOrCtrl+Shift+E',
                click: () => void launchNativeEditor(),
              },
              { type: 'separator' as const },
            ]
          : []),
        { role: 'reload' as const },
        { role: 'forceReload' as const },
        { type: 'separator' as const },
        { role: 'resetZoom' as const },
        { role: 'zoomIn' as const },
        { role: 'zoomOut' as const },
        { type: 'separator' as const },
        { role: 'togglefullscreen' as const },
        { role: 'toggleDevTools' as const },
      ],
    },
    {
      label: 'Agent',
      submenu: [
        {
          label: 'Open Agent Sidebar',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => mainWindow?.webContents.send('lord:open-agent-sidebar'),
        },
        {
          label: 'New Agent Session',
          accelerator: 'CmdOrCtrl+Shift+N',
          click: () => mainWindow?.webContents.send('lord:new-agent-session'),
        },
        { type: 'separator' as const },
        {
          label: 'Open MCP Hub',
          accelerator: 'CmdOrCtrl+Shift+M',
          click: () => mainWindow?.webContents.send('lord:open-mcp-hub'),
        },
      ],
    },
    { role: 'windowMenu' as const },
    {
      role: 'help' as const,
      submenu: [
        {
          label: 'LORD IDE Documentation',
          click: () => shell.openExternal('https://docs.lordide.dev'),
        },
        {
          label: 'GitHub',
          click: () => shell.openExternal('https://github.com/lordide/lord-ide'),
        },
        {
          label: 'Discord Community',
          click: () => shell.openExternal('https://discord.gg/lordide'),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  buildApplicationMenu();
  createWindow();
  getRuntime();

  if (!isDev) {
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});

app.on('before-quit', () => {
  embeddedServer?.close();
  void runtime?.dispose();
});

// ─── Basic & Workspace IPC ────────────────────────────────────────────────────

ipcMain.handle('lord:get-platform', () => process.platform);
ipcMain.handle('lord:get-version', () => app.getVersion());
ipcMain.handle('lord:workspace:get', () => activeWorkspaceRoot);
ipcMain.handle('lord:native-editor:open', () => {
  if (!nativeEditorEnabled) {
    dialog.showErrorBox(
      'Native Editor Disabled',
      'The GPUI native editor is an experimental perf surface. ' +
        'Set LORD_ENABLE_NATIVE_EDITOR=1 to enable it.',
    );
    return;
  }
  return launchNativeEditor();
});
ipcMain.handle('lord:workspace:open-folder', async () => {
  const win = mainWindow;
  const result = win
    ? await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
    : await dialog.showOpenDialog({ properties: ['openDirectory'] });
  if (result.canceled || result.filePaths.length === 0) return null;
  activeWorkspaceRoot = resolve(result.filePaths[0]!);
  const sep = process.platform === 'win32' ? ';' : ':';
  const existing = (process.env['LORD_ALLOWED_ROOTS'] ?? '').split(sep).filter(Boolean);
  if (!existing.includes(activeWorkspaceRoot)) {
    process.env['LORD_ALLOWED_ROOTS'] = [...existing, activeWorkspaceRoot].join(sep);
  }
  return activeWorkspaceRoot;
});

async function launchNativeEditor(): Promise<void> {
  if (!rendererServiceUrl) {
    dialog.showErrorBox(
      'Native Editor Unavailable',
      'The web service is not available. Start the LORD renderer and try again.',
    );
    return;
  }

  const executable = process.platform === 'win32' ? 'lord-native-editor.exe' : 'lord-native-editor';
  const packagedPath = join(process.resourcesPath, 'bin', executable);
  const developmentPath = resolve(
    app.getAppPath(),
    '..',
    '..',
    'native',
    'lord-zed-core',
    'target',
    'debug',
    executable,
  );
  const binaryPath = app.isPackaged
    ? packagedPath
    : existsSync(developmentPath)
      ? developmentPath
      : join(app.getAppPath(), 'resources', 'bin', executable);

  if (!existsSync(binaryPath)) {
    dialog.showErrorBox(
      'Native Editor Not Built',
      `Build the native editor before launching it:\n\n${binaryPath}`,
    );
    return;
  }

  const child = spawn(
    binaryPath,
    ['--root', activeWorkspaceRoot, '--service-url', rendererServiceUrl],
    {
      cwd: activeWorkspaceRoot,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    },
  );
  child.once('error', (error) => {
    dialog.showErrorBox('Could Not Launch Native Editor', error.message);
  });
  child.unref();
}
ipcMain.handle('lord:open-external', (_event, url: string) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) {
    return shell.openExternal(url);
  }
  throw new Error('Only http(s) URLs can be opened');
});

// ─── Agent IPC ────────────────────────────────────────────────────────────────

ipcMain.handle('lord:agent:create-session', (_e, agentType: string, provider?: string) => {
  const rt = getRuntime();
  return rt.createSession(agentType as never, (provider as never) ?? 'lord-free');
});

ipcMain.handle('lord:agent:skills', () => {
  return getRuntime().getSkills().map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    tags: s.tags,
  }));
});

ipcMain.handle(
  'lord:agent:send',
  async (
    _e,
    payload: { sessionId: string; message: string; skill?: string },
    onChunk?: unknown,
  ) => {
    const rt = getRuntime();
    const session = rt.getSession(payload.sessionId);
    if (!session) throw new Error('Unknown session');
    // Stream to renderer via webContents
    const win = mainWindow;
    const promptOptions: import('@lord/agent-runtime').AgentPromptOptions = {};
    if (payload.skill !== undefined) promptOptions.skill = payload.skill;
    return rt.sendMessage(
      payload.sessionId,
      payload.message,
      promptOptions,
      (chunk) => {
        if (chunk.delta && win && !win.isDestroyed()) {
          win.webContents.send('lord:agent:delta', { sessionId: payload.sessionId, delta: chunk.delta });
        }
      },
    );
  },
);

ipcMain.handle('lord:telemetry:get', () => ({
  platform: process.platform,
  arch: process.arch,
  readyToShowMs,
  rendererCrashes,
  uptimeMs: Date.now() - appLaunchAt,
}));

ipcMain.handle('lord:session:save', (_e, payload: unknown) => {
  const file = join(app.getPath('userData'), 'lord-session.json');
  let temporaryFile = `${file}.${process.pid}.tmp`;
  let fd: number | undefined;
  try {
    const serialized = JSON.stringify(payload ?? {});
    if (Buffer.byteLength(serialized, 'utf8') > 12 * 1024 * 1024) {
      return { ok: false, error: 'Session recovery data exceeds the 12 MB limit.' };
    }
    fd = openSync(temporaryFile, 'w', 0o600);
    writeFileSync(fd, serialized, 'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(temporaryFile, file);
    return { ok: true };
  } catch (err) {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore close failure after the original write error */ }
    }
    try { unlinkSync(temporaryFile); } catch { /* temporary file may not exist */ }
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle('lord:session:load', () => {
  const file = join(app.getPath('userData'), 'lord-session.json');
  if (!existsSync(file)) return null;
  try {
    if (statSync(file).size > 12 * 1024 * 1024) return null;
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
});

ipcMain.handle('lord:lifecycle:approval-proof', async (event, payload: unknown) => {
  const approvalWindow = mainWindow;
  if (!approvalWindow || event.sender !== approvalWindow.webContents) {
    return { ok: false, error: 'Approval requests must come from the active LORD window.' };
  }
  const frame = event.senderFrame;
  const frameUrl = frame?.url;
  if (!frame || !frame.isMainFrame || !frameUrl) return { ok: false, error: 'Approval requests must come from the main LORD renderer.' };
  let frameOrigin: string;
  try {
    frameOrigin = new URL(frameUrl).origin;
  } catch {
    return { ok: false, error: 'Could not verify the LORD renderer origin.' };
  }
  const allowedOrigins = new Set<string>();
  if (isDev) {
    allowedOrigins.add('http://localhost:3000');
    allowedOrigins.add('http://127.0.0.1:3000');
  } else if (rendererServiceUrl) {
    allowedOrigins.add(new URL(rendererServiceUrl).origin);
  }
  if (!allowedOrigins.has(frameOrigin)) {
    return { ok: false, error: 'Approval request came from an untrusted renderer origin.' };
  }
  if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid approval request.' };
  const request = payload as Record<string, unknown>;
  const runId = typeof request['runId'] === 'string' ? request['runId'] : '';
  const approvalId = typeof request['approvalId'] === 'string' ? request['approvalId'] : '';
  const decision = request['decision'];
  const principal = typeof request['principal'] === 'string' ? request['principal'].trim().slice(0, 128) : '';
  if (!runId || !approvalId || (decision !== 'approved' && decision !== 'denied') || !principal) {
    return { ok: false, error: 'Run, approval, decision, and display name are required.' };
  }
  try {
    const root = validateWorkspaceRoot(
      typeof request['root'] === 'string' ? request['root'] : null,
      activeWorkspaceRoot,
    );
    const approval = await getRuntime().getLifecycleApprovalForConfirmation(root, runId, approvalId);
    if (approval.mutation.toolId !== request['toolId'] || approval.mutation.environment !== request['environment']) {
      return { ok: false, error: 'The approval details changed. Refresh the lifecycle run and review it again.' };
    }
    // The native dialog is the user gesture. The signed proof is created only
    // after the user confirms the exact pending mutation shown here.
    const inputText = JSON.stringify(approval.mutation.input, null, 2).slice(0, 4_000);
    const actionWord = decision === 'approved' ? 'Approve' : 'Deny';
    const response = await dialog.showMessageBox(approvalWindow, {
      type: decision === 'approved' ? 'warning' : 'question',
      title: `${actionWord} Remote Mutation`,
      message: `${actionWord} ${approval.mutation.toolId} for ${approval.mutation.environment}?`,
      detail: [
        approval.mutation.summary,
        `Input:\n${inputText}`,
        `Rollback: ${approval.mutation.rollback ?? 'not provided'}`,
        '',
        'Approval records consent only. Execution remains a separate action.',
      ].join('\n\n'),
      buttons: ['Cancel', actionWord],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response.response !== 1) return { ok: false, cancelled: true };
    return {
      ok: true,
      proof: await getRuntime().createLifecycleApprovalProof(root, runId, approvalId, decision, principal),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

// ─── Public APIs IPC ──────────────────────────────────────────────────────────

ipcMain.handle('lord:apis:search', (_e, query: string, category?: string) => {
  return getRuntime().searchPublicApis(query ?? '', category);
});

// ─── MCP IPC ──────────────────────────────────────────────────────────────────

ipcMain.handle('lord:mcp:status', () => getRuntime().mcpHub.getStatus());

ipcMain.handle('lord:mcp:start', async (_e, id: string) => {
  const st = await getRuntime().mcpHub.start(id);
  return { id: st.id, state: st.state, pid: st.pid ?? null };
});

ipcMain.handle('lord:mcp:stop', async (_e, id: string) => {
  await getRuntime().mcpHub.stop(id);
  return { id, state: 'stopped' };
});

// ─── Terminal IPC ─────────────────────────────────────────────────────────────

ipcMain.handle(
  'lord:terminal:run',
  async (
    _e,
    payload: { command: string; args?: string[]; cwd?: string; timeoutMs?: number },
  ) => {
    // Enforce workspace containment and command safety
    const cwd = validateWorkspaceRoot(payload.cwd, activeWorkspaceRoot, [homedir()]);
    validateTerminalCommand([payload.command, ...(payload.args ?? [])].join(' '));

    return runCommand(payload.command, payload.args ?? [], {
      cwd,
      timeoutMs: Math.min(payload.timeoutMs ?? 120_000, 600_000),
      onOutput: (data) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('lord:terminal:output', data);
        }
      },
    });
  },
);

// Path of the bundled claw binary for the terminal panel
ipcMain.handle('lord:terminal:claw-path', () => {
  const bin = process.platform === 'win32' ? 'claw.exe' : 'claw';
  if (isDev) return resolve(process.cwd(), '../..', 'claw-bin', bin);
  return join(process.resourcesPath, 'bin', bin);
});

// ─── DevOps & Testing IPC ─────────────────────────────────────────────────────

const desktopExecutor = {
  exec: (command: string, args: string[], options?: { cwd?: string }) =>
    runCommand(command, args, { ...(options?.cwd ? { cwd: options.cwd } : {}), timeoutMs: 300_000 }),
};

ipcMain.handle('lord:devops:run', async (_e, payload: DevOpsActionRequest) => {
  return executeDevOpsAction(desktopExecutor, payload);
});

ipcMain.handle('lord:heretic:run', async (_e, payload: HereticActionRequest) => {
  return executeHereticAction(
    {
      exec: (command, args, options) =>
        runCommand(command, args, {
          ...(options?.cwd ? { cwd: options.cwd } : {}),
          ...(options?.env ? { env: options.env } : {}),
          timeoutMs: 600_000,
        }),
    },
    payload,
  );
});

ipcMain.handle(
  'lord:testing:run',
  async (
    _e,
    payload: {
      framework: 'playwright' | 'selenium' | 'testcontainers';
      cwd?: string;
      action?: string;
      options?: Record<string, unknown>;
    },
  ) => {
    const cwd = payload.cwd ? resolve(payload.cwd) : homedir();
    const opts = payload.options ?? {};
    if (payload.framework === 'selenium') {
      if (payload.action === 'gridStatus') {
        const client = new SeleniumGridClient(opts['gridUrl'] as string | undefined);
        return client.getStatus();
      }
      return runSeleniumSuite(cwd, opts);
    }
    if (payload.framework === 'playwright') {
      const target = (opts['target'] as string | undefined) ?? cwd;
      return new PlaywrightRunner().runTest(target, opts);
    }
    if (payload.framework === 'testcontainers') {
      const target = (opts['target'] as string | undefined) ?? cwd;
      return new TestcontainersRunner().runNodeContainerTest(target, { cwd, ...opts });
    }
    throw new Error(`Unsupported testing framework: ${String(payload.framework)}`);
  },
);
