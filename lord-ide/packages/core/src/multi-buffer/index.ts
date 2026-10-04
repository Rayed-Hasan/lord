// LORD IDE — Multi-Buffer (Phase 3.8)
// Zed-inspired multi-buffer: present excerpts from several files (or disjoint
// regions of one file) in a single unified editing session. Edits applied to
// an excerpt route back to the originating model with correct line offsets.

import type { LordTextModel, TextModelChange } from '../model/index.js';

export interface BufferExcerpt {
  /** Unique id of this excerpt within the multi-buffer. */
  id: string;
  model: LordTextModel;
  /** 0-based inclusive start line in the source model. */
  startLine: number;
  /** 0-based exclusive end line in the source model. */
  endLine: number;
  /** Header shown above the excerpt (e.g. "src/main.ts:40"). */
  header: string;
}

export interface MultiBufferRow {
  kind: 'header' | 'excerpt-line';
  /** For excerpt-line rows: the owning excerpt id. */
  excerptId?: string;
  /** Line within the source model (for excerpt lines). */
  sourceLine?: number;
  text: string;
}

export class MultiBuffer {
  private excerpts: BufferExcerpt[] = [];
  private readonly unlisteners = new Map<string, () => void>();

  /** Add an excerpt range from a model. */
  public addExcerpt(model: LordTextModel, startLine: number, endLine: number, header?: string): string {
    const id = `x${this.excerpts.length + 1}`;
    const excerpt: BufferExcerpt = {
      id,
      model,
      startLine: Math.max(0, startLine),
      endLine: endLine,
      header: header ?? `${model.uri.path}:${startLine + 1}-${endLine}`,
    };
    this.excerpts.push(excerpt);
    this.unlisteners.set(
      id,
      model.onChange((changes) => this.onModelChange(excerpt, changes)),
    );
    return id;
  }

  public removeExcerpt(id: string): void {
    this.unlisteners.get(id)?.();
    this.unlisteners.delete(id);
    this.excerpts = this.excerpts.filter((e) => e.id !== id);
  }

  public get excerptCount(): number {
    return this.excerpts.length;
  }

  /**
   * The unified row list: a header row per excerpt, then its lines.
   * This is what the editor renders; row indices are the multi-buffer's
   * coordinate space.
   */
  public rows(): MultiBufferRow[] {
    const rows: MultiBufferRow[] = [];
    for (const excerpt of this.excerpts) {
      rows.push({ kind: 'header', text: excerpt.header, excerptId: excerpt.id });
      for (let line = excerpt.startLine; line < Math.min(excerpt.endLine, excerpt.model.lineCount); line++) {
        rows.push({
          kind: 'excerpt-line',
          excerptId: excerpt.id,
          sourceLine: line,
          text: excerpt.model.getLine(line),
        });
      }
    }
    return rows;
  }

  /** Map a multi-buffer row index to its source location. */
  public resolveRow(rowIndex: number): { excerpt: BufferExcerpt; sourceLine: number } | null {
    const rows = this.rows();
    const row = rows[rowIndex];
    if (!row || row.kind !== 'excerpt-line' || row.sourceLine === undefined) return null;
    const excerpt = this.excerpts.find((e) => e.id === row.excerptId);
    if (!excerpt) return null;
    return { excerpt, sourceLine: row.sourceLine };
  }

  /**
   * Edit a source line through the multi-buffer. The text replaces the whole
   * source line in the originating model — other excerpts of the same model
   * update automatically via model change events.
   */
  public editLine(rowIndex: number, newText: string): boolean {
    const resolved = this.resolveRow(rowIndex);
    if (!resolved) return false;
    resolved.excerpt.model.replaceLines(resolved.sourceLine, resolved.sourceLine + 1, [newText]);
    return true;
  }

  /** All models involved in this multi-buffer session. */
  public models(): LordTextModel[] {
    return [...new Set(this.excerpts.map((e) => e.model))];
  }

  public dispose(): void {
    for (const un of this.unlisteners.values()) un();
    this.unlisteners.clear();
    this.excerpts = [];
  }

  private onModelChange(excerpt: BufferExcerpt, changes: TextModelChange[]): void {
    // If the model shrank, clamp the excerpt range
    if (excerpt.endLine > excerpt.model.lineCount) {
      excerpt.endLine = excerpt.model.lineCount;
    }
    void changes;
  }
}
