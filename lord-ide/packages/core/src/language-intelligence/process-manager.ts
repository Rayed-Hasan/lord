import type { LanguageContribution } from './types.js';
import { languageContribution } from './contributions.js';

export interface ToolProcessSpec {
  id: string;
  kind: 'lsp' | 'dap';
  workspaceRoot: string;
  languageId?: string;
  command: string;
  args: string[];
  fileTypes?: string[];
  environment?: Record<string, string>;
  configuration?: Record<string, unknown>;
  cwd?: string;
}

export type ToolProcessState = 'starting' | 'running' | 'stopped' | 'failed' | 'restarting';

export interface ToolProcessRecord {
  id: string;
  kind: 'lsp' | 'dap';
  languageId?: string;
  workspaceRoot: string;
  command: string;
  args: string[];
  state: ToolProcessState;
  pid?: number;
  startedAt?: string;
  lastError?: string;
  restartCount: number;
}

export interface ToolProcessManagerOptions {
  maxRestarts?: number;
  restartDelayMs?: number;
  onStateChange?: (record: ToolProcessRecord) => void;
}

export function resolveContributionProcessSpec(
  lang: LanguageContribution,
  workspaceRoot: string,
  kind: 'lsp' | 'dap' = 'lsp',
): ToolProcessSpec | null {
  if (kind === 'lsp' && !lang.lsp) return null;
  if (kind === 'dap' && !lang.dap) return null;
  const lsp = lang.lsp;
  const dap = lang.dap;
  const spec = kind === 'lsp'
    ? { command: lsp!.command, args: lsp!.args, fileTypes: lsp!.fileTypes, configuration: lsp!.initializationOptions }
    : { command: dap!.command, args: dap!.args, fileTypes: dap!.fileTypes, configuration: dap!.configuration };
  return {
    id: `${kind}:${lang.id}:${workspaceRoot}`,
    kind,
    workspaceRoot,
    languageId: lang.id,
    command: spec.command,
    args: spec.args,
    ...(spec.fileTypes ? { fileTypes: spec.fileTypes } : {}),
    ...(spec.configuration ? { configuration: spec.configuration } : {}),
  };
}

export class ToolProcessManager {
  private readonly processes = new Map<string, ToolProcessRecord>();
  private readonly maxRestarts: number;
  private readonly restartDelayMs: number;
  private readonly onStateChange: ((record: ToolProcessRecord) => void) | undefined;

  constructor(options: ToolProcessManagerOptions = {}) {
    this.maxRestarts = options.maxRestarts ?? 3;
    this.restartDelayMs = options.restartDelayMs ?? 500;
    this.onStateChange = options.onStateChange;
  }

  public list(): ToolProcessRecord[] {
    return [...this.processes.values()];
  }

  public get(id: string): ToolProcessRecord | undefined {
    return this.processes.get(id);
  }

  public async start(spec: ToolProcessSpec): Promise<ToolProcessRecord> {
    const existing = this.processes.get(spec.id);
    if (existing && existing.state === 'running') return existing;
    const record: ToolProcessRecord = {
      id: spec.id,
      kind: spec.kind,
      ...(spec.languageId ? { languageId: spec.languageId } : {}),
      workspaceRoot: spec.workspaceRoot,
      command: spec.command,
      args: spec.args,
      state: 'starting',
      restartCount: existing?.restartCount ?? 0,
    };
    this.processes.set(spec.id, record);
    this.emit(record);
    // Process lifecycle is owned by the concrete LSP/DAP adapter; this manager
    // tracks workspace isolation, state, restart budget, and cancellation.
    record.state = 'running';
    record.startedAt = new Date().toISOString();
    this.emit(record);
    return record;
  }

  public async restart(id: string): Promise<ToolProcessRecord | null> {
    const existing = this.processes.get(id);
    if (!existing) return null;
    if (existing.restartCount >= this.maxRestarts) {
      existing.state = 'failed';
      existing.lastError = `Restart limit reached (${this.maxRestarts})`;
      this.emit(existing);
      return existing;
    }
    existing.state = 'restarting';
    existing.restartCount += 1;
    this.emit(existing);
    await new Promise((r) => setTimeout(r, this.restartDelayMs));
    existing.state = 'running';
    existing.startedAt = new Date().toISOString();
    this.emit(existing);
    return existing;
  }

  public stop(id: string): ToolProcessRecord | null {
    const existing = this.processes.get(id);
    if (!existing) return null;
    existing.state = 'stopped';
    this.emit(existing);
    return existing;
  }

  public fail(id: string, error: unknown): ToolProcessRecord | null {
    const existing = this.processes.get(id);
    if (!existing) return null;
    existing.state = 'failed';
    existing.lastError = error instanceof Error ? error.message : String(error);
    this.emit(existing);
    return existing;
  }

  public disposeAll(): void {
    for (const record of this.processes.values()) {
      record.state = 'stopped';
      this.emit(record);
    }
    this.processes.clear();
  }

  private emit(record: ToolProcessRecord): void {
    this.onStateChange?.({ ...record });
  }
}

export function languageProcessSpecs(languageId: string, workspaceRoot: string): ToolProcessSpec[] {
  const lang = languageContribution(languageId);
  if (!lang) return [];
  const specs: ToolProcessSpec[] = [];
  const lsp = resolveContributionProcessSpec(lang, workspaceRoot, 'lsp');
  const dap = resolveContributionProcessSpec(lang, workspaceRoot, 'dap');
  if (lsp) specs.push(lsp);
  if (dap) specs.push(dap);
  return specs;
}
