// LORD IDE — Notebook Engine (Phase 4.1, 4.5)
// Quarto/Jupyter-style notebook model: ordered cells (code / markdown /
// raw), execution state machine, output capture (text, html, image, error),
// and kernel registry for Python / R / Node / Quarto preview.

export type NotebookCellKind = 'code' | 'markdown' | 'raw';

export type CellExecutionState =
  | 'idle'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface NotebookOutput {
  kind: 'text' | 'html' | 'image' | 'error' | 'stream';
  /** Text content for text/stream/error; data-URL for image; html string. */
  data: string;
  /** MIME type when known (e.g. image/png, text/html). */
  mimeType?: string;
  /** Output ordering within a cell. */
  timestamp: number;
}

export interface NotebookCell {
  id: string;
  kind: NotebookCellKind;
  source: string;
  outputs: NotebookOutput[];
  executionState: CellExecutionState;
  executionCount?: number;
  /** Milliseconds the last execution took. */
  durationMs?: number;
}

export interface NotebookMetadata {
  kernel: 'python' | 'r' | 'node' | 'quarto' | 'none';
  title?: string;
  /** Quarto format (html/pdf/docx) when metadata.kernel === 'quarto'. */
  format?: string;
}

export interface NotebookSnapshot {
  metadata: NotebookMetadata;
  cells: NotebookCell[];
}

let cellCounter = 0;
function newCellId(): string {
  return `cell-${++cellCounter}-${Date.now().toString(36)}`;
}

export type CellExecutor = (
  cell: NotebookCell,
  emit: (output: NotebookOutput) => void,
) => Promise<{ error?: string; durationMs: number }>;

/**
 * The notebook document. Editors bind to this; the kernel host executes
 * cells and reports outputs through `emitOutput` / `completeCell`.
 */
export class NotebookDocument {
  public metadata: NotebookMetadata;
  private cells: NotebookCell[] = [];
  private readonly listeners = new Set<(doc: NotebookDocument) => void>();

  constructor(metadata?: Partial<NotebookMetadata>) {
    this.metadata = { kernel: 'none', ...metadata };
  }

  public addCell(kind: NotebookCellKind, source = '', afterId?: string): NotebookCell {
    const cell: NotebookCell = {
      id: newCellId(),
      kind,
      source,
      outputs: [],
      executionState: 'idle',
    };
    if (afterId === undefined) {
      this.cells.push(cell);
    } else {
      const idx = this.cells.findIndex((c) => c.id === afterId);
      this.cells.splice(idx >= 0 ? idx + 1 : this.cells.length, 0, cell);
    }
    this.notify();
    return cell;
  }

  public removeCell(id: string): void {
    this.cells = this.cells.filter((c) => c.id !== id);
    this.notify();
  }

  public moveCell(id: string, direction: 'up' | 'down'): void {
    const idx = this.cells.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const target = direction === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= this.cells.length) return;
    const [cell] = this.cells.splice(idx, 1);
    this.cells.splice(target, 0, cell!);
    this.notify();
  }

  public getCell(id: string): NotebookCell | undefined {
    return this.cells.find((c) => c.id === id);
  }

  public listCells(): NotebookCell[] {
    return [...this.cells];
  }

  public updateSource(id: string, source: string): void {
    const cell = this.getCell(id);
    if (!cell) return;
    cell.source = source;
    this.notify();
  }

  public emitOutput(id: string, output: NotebookOutput): void {
    const cell = this.getCell(id);
    if (!cell) return;
    cell.outputs.push(output);
    this.notify();
  }

  public clearOutputs(id?: string): void {
    const targets = id ? this.cells.filter((c) => c.id === id) : this.cells;
    for (const cell of targets) cell.outputs = [];
    this.notify();
  }

  public setExecutionState(id: string, state: CellExecutionState, executionCount?: number, durationMs?: number): void {
    const cell = this.getCell(id);
    if (!cell) return;
    cell.executionState = state;
    if (executionCount !== undefined) cell.executionCount = executionCount;
    if (durationMs !== undefined) cell.durationMs = durationMs;
    this.notify();
  }

  /** Execute every code cell top-to-bottom (Run All). */
  public async runAll(executor: CellExecutor): Promise<{ ran: number; failed: number }> {
    let ran = 0;
    let failed = 0;
    for (const cell of this.cells) {
      if (cell.kind !== 'code') continue;
      const ok = await this.runCell(cell.id, executor);
      ran++;
      if (!ok) failed++;
    }
    return { ran, failed };
  }

  /** Execute one cell through the kernel. Returns success. */
  public async runCell(id: string, executor: CellExecutor): Promise<boolean> {
    const cell = this.getCell(id);
    if (!cell || cell.kind !== 'code') return false;

    this.setExecutionState(id, 'running');
    cell.outputs = [];

    let count = 0;
    for (const c of this.cells) {
      if (c.kind === 'code' && c.executionCount !== undefined) count = Math.max(count, c.executionCount);
    }
    cell.executionCount = count + 1;

    try {
      const result = await executor(cell, (output) => this.emitOutput(id, output));
      if (result.error) {
        this.emitOutput(id, { kind: 'error', data: result.error, timestamp: Date.now() });
        this.setExecutionState(id, 'failed', cell.executionCount, result.durationMs);
        return false;
      }
      this.setExecutionState(id, 'completed', cell.executionCount, result.durationMs);
      return true;
    } catch (err) {
      this.emitOutput(id, {
        kind: 'error',
        data: err instanceof Error ? err.message : String(err),
        timestamp: Date.now(),
      });
      this.setExecutionState(id, 'failed', cell.executionCount, 0);
      return false;
    }
  }

  /** Quarto/Jupyter JSON serialization (portable subset). */
  public toJSON(): NotebookSnapshot {
    return { metadata: this.metadata, cells: this.cells.map((c) => ({ ...c })) };
  }

  public static fromJSON(json: NotebookSnapshot): NotebookDocument {
    const doc = new NotebookDocument(json.metadata);
    for (const cell of json.cells) {
      doc.cells.push({ ...cell, outputs: [...cell.outputs] });
    }
    return doc;
  }

  public onChange(listener: (doc: NotebookDocument) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l(this);
  }
}

// ─── Kernel registry ──────────────────────────────────────────────────────────

export interface KernelInfo {
  id: NotebookMetadata['kernel'];
  displayName: string;
  languages: string[];
  /** Command prefix used by the REPL host to evaluate a snippet. */
  command: string;
  fileExtension: string;
  /** Whether plots render inline (matplotlib/ggplot2 support). */
  inlinePlots: boolean;
}

export const BUILTIN_KERNELS: KernelInfo[] = [
  {
    id: 'python',
    displayName: 'Python 3',
    languages: ['python'],
    command: 'python',
    fileExtension: 'py',
    inlinePlots: true,
  },
  {
    id: 'r',
    displayName: 'R',
    languages: ['r'],
    command: 'Rscript',
    fileExtension: 'R',
    inlinePlots: true,
  },
  {
    id: 'node',
    displayName: 'Node.js',
    languages: ['javascript', 'typescript'],
    command: 'node',
    fileExtension: 'js',
    inlinePlots: false,
  },
  {
    id: 'quarto',
    displayName: 'Quarto',
    languages: ['markdown', 'python', 'r'],
    command: 'quarto',
    fileExtension: 'qmd',
    inlinePlots: true,
  },
];
