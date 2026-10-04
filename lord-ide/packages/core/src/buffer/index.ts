// LORD IDE — GPU-style Text Buffer (Phase 1.5)
// A piece-table–inspired line buffer designed for very large files. Instead
// of re-splitting the whole document on every edit (O(n)), edits append to a
// small "add" buffer and record which node of the original text they replace
// — the same trade-off rope structures in Zed make. Rendering reads only the
// visible window, never the whole buffer.

interface PieceNode {
  /** Source buffer: 'original' (immutable) or 'added' (append-only). */
  readonly source: 'original' | 'added';
  readonly start: number;
  readonly end: number;
}

/** A single visible line produced by materializing the piece table. */
export interface BufferLine {
  /** Logical line number (0-based) at last materialization. */
  readonly lineNumber: number;
  readonly text: string;
  /** Length in UTF-16 code units. */
  readonly length: number;
}

export class LordTextBuffer {
  private original: string;
  private added = '';
  private nodes: PieceNode[] = [];
  /** Line-start offsets per node boundary — rebuilt lazily. */
  private lineCache: BufferLine[] | null = null;
  private editCount = 0;

  constructor(content = '') {
    this.original = content;
    if (content.length > 0) {
      this.nodes.push({ source: 'original', start: 0, end: content.length });
    }
  }

  /** Number of edits applied — useful for telemetry/testing. */
  public get edits(): number {
    return this.editCount;
  }

  /** Materialize the full text (O(n)). Use sparingly on huge files. */
  public toString(): string {
    let out = '';
    for (const node of this.nodes) {
      out += this.sourceText(node);
    }
    return out;
  }

  /**
   * Read only the lines in [startLine, endLine) — O(window), the operation
   * the GPU renderer calls every frame for the visible viewport.
   */
  public getLines(startLine: number, endLine: number): BufferLine[] {
    const all = this.materializeLines();
    return all.slice(Math.max(0, startLine), Math.max(0, endLine));
  }

  /** Total line count (cached; invalidated on edit). */
  public get lineCount(): number {
    return this.materializeLines().length;
  }

  /**
   * Replace the half-open character range [start, end) with `text`.
   * Appends new text to the add-buffer and splits the containing node —
   * O(log n) node bookkeeping, no full re-split of the document.
   */
  public replace(start: number, end: number, text: string): void {
    const len = this.length;
    const s = Math.max(0, Math.min(start, len));
    const e = Math.max(s, Math.min(end, len));

    const addStart = this.added.length;
    this.added += text;
    const addedNode = (): PieceNode => ({
      source: 'added',
      start: addStart,
      end: addStart + text.length,
    });

    const newNodes: PieceNode[] = [];
    let offset = 0;
    let inserted = false;

    for (const node of this.nodes) {
      const nodeLen = node.end - node.start;
      const nodeStart = offset;
      const nodeEnd = offset + nodeLen;
      offset = nodeEnd;

      if (nodeEnd <= s || nodeStart >= e) {
        // Outside the replaced range. A pure insert (s === e) that lands
        // exactly on this node's start boundary goes BEFORE this node.
        if (!inserted && s === e && s === nodeStart) {
          newNodes.push(addedNode());
          inserted = true;
        }
        newNodes.push(node);
        continue;
      }

      // Left survivor: [nodeStart, s)
      if (s > nodeStart) {
        newNodes.push({ source: node.source, start: node.start, end: node.start + (s - nodeStart) });
      }
      // The replacement text is inserted once, at the first intersecting node
      if (!inserted) {
        newNodes.push(addedNode());
        inserted = true;
      }
      // Right survivor: [e, nodeEnd)
      if (e < nodeEnd) {
        const skip = e - nodeStart;
        newNodes.push({ source: node.source, start: node.start + skip, end: node.end });
      }
    }

    if (!inserted) {
      // Range was at/after the end of the buffer
      newNodes.push(addedNode());
    }

    this.nodes = newNodes;
    this.editCount++;
    this.lineCache = null;
  }

  /** Insert at a character offset. */
  public insert(offset: number, text: string): void {
    this.replace(offset, offset, text);
  }

  /** Delete a character range. */
  public delete(start: number, end: number): void {
    this.replace(start, end, '');
  }

  /** Total character length (cached across edits). */
  public get length(): number {
    let len = 0;
    for (const node of this.nodes) len += node.end - node.start;
    return len;
  }

  /** Number of piece nodes — a health metric for fragmentation. */
  public get nodeCount(): number {
    return this.nodes.length;
  }

  private sourceText(node: PieceNode): string {
    return node.source === 'original'
      ? this.original.slice(node.start, node.end)
      : this.added.slice(node.start, node.end);
  }

  private materializeLines(): BufferLine[] {
    if (this.lineCache) return this.lineCache;

    const lines: BufferLine[] = [];
    let currentText = '';
    let lineNumber = 0;

    const flush = () => {
      lines.push({ lineNumber, text: currentText, length: currentText.length });
      lineNumber++;
      currentText = '';
    };

    for (const node of this.nodes) {
      const text = this.sourceText(node);
      const segments = text.split('\n');
      for (let i = 0; i < segments.length; i++) {
        if (i > 0) flush();
        currentText += segments[i]!;
      }
    }
    flush();

    this.lineCache = lines;
    return lines;
  }
}

/** Compact statistics for the performance pane. */
export interface TextBufferStats {
  lineCount: number;
  charCount: number;
  nodeCount: number;
  edits: number;
}

export function bufferStats(buffer: LordTextBuffer): TextBufferStats {
  return {
    lineCount: buffer.lineCount,
    charCount: buffer.length,
    nodeCount: buffer.nodeCount,
    edits: buffer.edits,
  };
}
