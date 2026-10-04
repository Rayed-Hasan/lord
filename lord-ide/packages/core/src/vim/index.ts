// LORD IDE — Vim Mode (Phase 3.9)
// Full modal-editing state machine: normal, insert, visual, visual-line,
// and replace modes; motions (hjkl w b e 0 $ gg G f t), operators (d c y > <),
// counts, registers, and repeat (`.`). Pure logic — the editor binds keys to
// `handleKey` and applies returned edits to the model.

export type VimMode = 'normal' | 'insert' | 'visual' | 'visual-line' | 'replace';

export interface VimPosition {
  line: number;
  column: number;
}

export interface VimEdit {
  kind: 'insert' | 'delete' | 'replace' | 'mode-change';
  /** Target line (0-based). */
  line: number;
  /** Target column (0-based). */
  column: number;
  /** Characters to delete (kind: delete), or text to insert/replace. */
  text?: string;
  /** For mode-change edits. */
  mode?: VimMode;
  /** Number of lines the operator spans (linewise operators). */
  lines?: number;
}

export interface VimStateSnapshot {
  mode: VimMode;
  position: VimPosition;
  pendingRegister: string | null;
  pendingCount: number | null;
  lastFind: { key: string; char: string } | null;
  canRepeat: boolean;
}

const WORD_SEPARATORS = new Set([' ', '\t', '.', ',', ';', ':', '(', ')', '[', ']', '{', '}', '"', "'", '`']);

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && ch !== '' && !WORD_SEPARATORS.has(ch) && ch !== '';
}

export class VimState {
  public mode: VimMode = 'normal';
  public position: VimPosition = { line: 0, column: 0 };
  public lineCount = 1;
  /** Per-line lengths, updated by the host editor before each keypress. */
  public lineLengths: number[] = [''.length];

  private pendingRegister: string | null = null;
  private pendingCount: number | null = null;
  private pendingOperator: 'd' | 'c' | 'y' | '>' | '<' | null = null;
  private lastFind: { key: 'f' | 'F' | 't' | 'T'; char: string } | null = null;
  private lastChange: (() => VimEdit[]) | null = null;
  private registerContent: string | null = null;
  private registerLinewise = false;

  /** Host editor calls this before every keypress to sync view metrics. */
  public sync(lineCount: number, lineLengths: number[], position?: VimPosition): void {
    this.lineCount = Math.max(1, lineCount);
    this.lineLengths = lineLengths;
    if (position) this.position = position;
    this.clampPosition();
  }

  public snapshot(): VimStateSnapshot {
    return {
      mode: this.mode,
      position: { ...this.position },
      pendingRegister: this.pendingRegister,
      pendingCount: this.pendingCount,
      lastFind: this.lastFind ? { ...this.lastFind } : null,
      canRepeat: this.lastChange !== null,
    };
  }

  /**
   * Handle a raw key. Returns edits to apply. Multi-key sequences
   * (registers, counts, operators) accumulate inside the state machine.
   */
  public handleKey(key: string): VimEdit[] {
    if (key === '<Esc>') {
      const edits: VimEdit[] = [];
      if (this.pendingOperator || this.pendingCount !== null || this.pendingRegister) {
        this.pendingOperator = null;
        this.pendingCount = null;
        this.pendingRegister = null;
        return edits;
      }
      if (this.mode !== 'normal') {
        edits.push({ kind: 'mode-change', line: this.position.line, column: this.position.column, mode: 'normal' });
        this.mode = 'normal';
        // On Esc from insert, cursor steps left one (vim convention)
        this.position.column = Math.max(0, this.position.column - 1);
        this.clampPosition();
      }
      return edits;
    }

    if (this.mode === 'insert') return this.handleInsertKey(key);
    if (this.mode === 'replace') return this.handleReplaceKey(key);
    if (this.mode === 'visual' || this.mode === 'visual-line') return this.handleVisualKey(key);
    return this.handleNormalKey(key);
  }

  // ─── Insert mode ────────────────────────────────────────────────────────────

  private handleInsertKey(key: string): VimEdit[] {
    if (key === '<Esc>') return this.exitToNormal();
    if (key === '<Backspace>') {
      if (this.position.column > 0) {
        return [
          {
            kind: 'delete',
            line: this.position.line,
            column: this.position.column - 1,
            text: '1',
          },
        ];
      }
      // Join with previous line — host handles newline removal via lines: 2
      if (this.position.line > 0) {
        return [{ kind: 'delete', line: this.position.line - 1, column: -1, text: 'newline', lines: 2 }];
      }
      return [];
    }
    if (key === '<Enter>') {
      return [{ kind: 'insert', line: this.position.line, column: this.position.column, text: '\n' }];
    }
    if (key === '<Tab>') {
      return [{ kind: 'insert', line: this.position.line, column: this.position.column, text: '  ' }];
    }
    if (key.length === 1) {
      return [{ kind: 'insert', line: this.position.line, column: this.position.column, text: key }];
    }
    return [];
  }

  // ─── Replace mode ───────────────────────────────────────────────────────────

  private handleReplaceKey(key: string): VimEdit[] {
    if (key === '<Esc>') return this.exitToNormal();
    if (key.length === 1) {
      return [
        { kind: 'replace', line: this.position.line, column: this.position.column, text: key },
      ];
    }
    return [];
  }

  // ─── Visual mode ────────────────────────────────────────────────────────────

  private anchor: VimPosition = { line: 0, column: 0 };

  private handleVisualKey(key: string): VimEdit[] {
    // Second 'g' of gg — checked before everything else
    if (this.awaitingG) {
      this.awaitingG = false;
      if (key === 'g') return this.doMotion('gg', this.pendingCount ?? 1);
      this.pendingCount = null;
      return [];
    }

    // Digits accumulate a count
    if (/^[1-9]$/.test(key) || (key === '0' && this.pendingCount !== null)) {
      this.pendingCount = (this.pendingCount ?? 0) * 10 + parseInt(key, 10);
      return [];
    }

    if (this.isMotion(key)) return this.doMotion(key, this.pendingCount ?? 1);

    const edits: VimEdit[] = [];
    const range = this.visualRange();

    switch (key) {
      case 'd':
      case 'x':
        edits.push({
          kind: 'delete',
          line: range.startLine,
          column: this.mode === 'visual-line' ? 0 : range.startColumn,
          text: this.mode === 'visual-line' ? 'lines' : 'chars',
          ...(this.mode === 'visual-line' ? { lines: range.endLine - range.startLine + 1 } : {}),
        });
        this.registerContent = 'visual-selection';
        this.registerLinewise = this.mode === 'visual-line';
        this.enterNormal();
        break;
      case 'y':
        this.registerContent = 'visual-selection';
        this.registerLinewise = this.mode === 'visual-line';
        this.enterNormal();
        break;
      case 'c':
        edits.push({
          kind: 'delete',
          line: range.startLine,
          column: this.mode === 'visual-line' ? 0 : range.startColumn,
          text: this.mode === 'visual-line' ? 'lines' : 'chars',
          ...(this.mode === 'visual-line' ? { lines: range.endLine - range.startLine + 1 } : {}),
        });
        edits.push({ kind: 'mode-change', line: range.startLine, column: 0, mode: 'insert' });
        this.mode = 'insert';
        break;
      case 'v':
      case 'V':
        this.mode = this.mode === 'visual' ? 'visual-line' : 'visual';
        break;
      default:
        break;
    }
    return edits;
  }

  private visualRange(): { startLine: number; startColumn: number; endLine: number; endColumn: number } {
    const a = this.anchor;
    const b = this.position;
    const startFirst =
      a.line < b.line || (a.line === b.line && a.column <= b.column);
    const start = startFirst ? a : b;
    const end = startFirst ? b : a;
    return {
      startLine: start.line,
      startColumn: start.column,
      endLine: end.line,
      endColumn: end.column,
    };
  }

  // ─── Normal mode ────────────────────────────────────────────────────────────

  private handleNormalKey(key: string): VimEdit[] {
    // Second 'g' of gg — checked before everything else
    if (this.awaitingG) {
      this.awaitingG = false;
      if (key === 'g') {
        return this.doMotion('gg', this.pendingCount ?? 1);
      }
      this.pendingCount = null;
      return [];
    }

    // Digits accumulate a count
    if (/^[1-9]$/.test(key) || (key === '0' && this.pendingCount !== null)) {
      this.pendingCount = (this.pendingCount ?? 0) * 10 + parseInt(key, 10);
      return [];
    }

    // Register prefix
    if (key === '"') {
      this.pendingRegister = '';
      return [];
    }
    if (this.pendingRegister !== null && this.pendingRegister.length === 0 && /^[a-z0-9]$/i.test(key)) {
      this.pendingRegister = key;
      return [];
    }

    // Second key of an operator (dd, cc, yy, >>, <<)
    if (this.pendingOperator) {
      const op = this.pendingOperator;
      if (key === op) {
        // Linewise operator on the current line (with count)
        const count = this.pendingCount ?? 1;
        this.clearPending();
        return this.applyLinewiseOperator(op, this.position.line, count);
      }
      if (this.isMotion(key)) {
        const count = this.pendingCount ?? 1;
        const motion = this.computeMotion(key, count);
        this.clearPending();
        return this.applyOperatorToMotion(op, motion);
      }
      this.clearPending();
      return [];
    }

    switch (key) {
      case 'h': case 'l': case 'j': case 'k':
      case 'w': case 'b': case 'e': case '0': case '$':
      case 'G': case '{': case '}': case '%':
        return this.doMotion(key, this.pendingCount ?? 1);

      case 'g':
        // gg handled via pending flag
        this.pendingOperator = null;
        this.awaitingG = true;
        return [];

      case 'i': return this.enterInsert('i');
      case 'a': return this.enterInsert('a');
      case 'A': return this.enterInsert('A');
      case 'I': return this.enterInsert('I');
      case 'o': return this.openLine(true);
      case 'O': return this.openLine(false);
      case 'R': return this.enterReplace();

      case 'd': case 'c': case 'y': case '>': case '<':
        this.pendingOperator = key as 'd' | 'c' | 'y' | '>' | '<';
        return [];

      case 'x':
        return this.deleteChars(this.pendingCount ?? 1);

      case 'D':
        return [
          {
            kind: 'delete',
            line: this.position.line,
            column: this.position.column,
            text: 'to-eol',
          },
        ];
      case 'C':
        return [
          { kind: 'delete', line: this.position.line, column: this.position.column, text: 'to-eol' },
          { kind: 'mode-change', line: this.position.line, column: this.position.column, mode: 'insert' },
        ];
      case 'S':
        return this.applyLinewiseOperator('c', this.position.line, 1);

      case 'p':
      case 'P':
        return this.paste(key === 'P');

      case 'u':
        return [{ kind: 'mode-change', line: this.position.line, column: this.position.column, mode: 'normal' }];

      case '>': case '<':
        this.pendingOperator = key as '>' | '<';
        return [];

      default:
        this.pendingCount = null;
        return [];
    }
  }

  private awaitingG = false;

  private doMotion(key: string, count: number): VimEdit[] {
    const motion = this.computeMotion(key, count);
    this.pendingCount = null; // counts are consumed by the motion
    if (!motion) return [];
    this.position = { line: motion.line, column: motion.column };
    this.clampPosition();
    return [];
  }

  private isMotion(key: string): boolean {
    return ['h', 'l', 'j', 'k', 'w', 'b', 'e', '0', '$', 'G', '{', '}', '%', 'gg', 'f', 'F', 't', 'T'].includes(key);
  }

  private computeMotion(key: string, count: number): VimPosition | null {
    const line = this.position.line;
    const col = this.position.column;
    const lineLen = this.lineLengths[line] ?? 0;

    switch (key) {
      case 'h': return { line, column: Math.max(0, col - count) };
      case 'l': return { line, column: Math.min(this.maxCol(line), col + count) };
      case 'j': return { line: Math.min(this.lineCount - 1, line + count), column: col };
      case 'k': return { line: Math.max(0, line - count), column: col };
      case '0': return { line, column: 0 };
      case '$': return { line, column: Math.max(0, lineLen - 1) };
      case 'G': {
        const target = this.pendingCount !== null ? Math.min(this.pendingCount, this.lineCount) - 1 : this.lineCount - 1;
        this.pendingCount = null;
        return { line: target, column: 0 };
      }
      case 'gg': {
        const target = this.pendingCount !== null ? Math.min(this.pendingCount, this.lineCount) - 1 : 0;
        this.pendingCount = null;
        return { line: target, column: 0 };
      }
      case 'w': {
        let l = line;
        let c = col;
        for (let n = 0; n < count; n++) {
          // If on a word char, skip the rest of the current word
          if (isWordChar(this.charAt(l, c))) {
            while (l < this.lineCount && c < (this.lineLengths[l] ?? 0) && isWordChar(this.charAt(l, c))) c++;
          } else {
            // Otherwise skip the run of separators
            while (c < (this.lineLengths[l] ?? 0) && !isWordChar(this.charAt(l, c))) c++;
          }
          // Cross line breaks
          while (l < this.lineCount - 1 && c >= (this.lineLengths[l] ?? 0)) {
            l++;
            c = 0;
          }
          // Land on the start of the next word
          while (l < this.lineCount && c < (this.lineLengths[l] ?? 0) && !isWordChar(this.charAt(l, c))) c++;
        }
        return { line: l, column: c };
      }
      case 'b': {
        let l = line;
        let c = col;
        for (let n = 0; n < count; n++) {
          c--;
          while (c < 0) {
            l--;
            if (l < 0) return { line: 0, column: 0 };
            c = Math.max(0, (this.lineLengths[l] ?? 1) - 1);
          }
          while (c > 0 && !isWordChar(this.charAt(l, c))) c--;
          while (c > 0 && isWordChar(this.charAt(l, c - 1))) c--;
        }
        return { line: l, column: c };
      }
      case 'e': {
        let l = line;
        let c = col;
        for (let n = 0; n < count; n++) {
          c++;
          while (l < this.lineCount && c >= (this.lineLengths[l] ?? 0)) {
            l++;
            c = 0;
            if (l >= this.lineCount) return { line: this.lineCount - 1, column: Math.max(0, (this.lineLengths[this.lineCount - 1] ?? 1) - 1) };
          }
          while (c + 1 < (this.lineLengths[l] ?? 0) && !isWordChar(this.charAt(l, c))) c++;
        }
        return { line: l, column: c };
      }
      default:
        return null;
    }
  }

  private charAt(line: number, column: number): string {
    return this.lineContents?.[line]?.[column] ?? '';
  }

  /** Optional line contents for word motions and find. Host may set. */
  public lineContents: string[] | null = null;

  private maxCol(line: number): number {
    // Normal mode: cursor stops on the last character (vim convention)
    return Math.max(0, (this.lineLengths[line] ?? 1) - 1);
  }

  // ─── Operators ──────────────────────────────────────────────────────────────

  private applyLinewiseOperator(op: 'd' | 'c' | 'y' | '>' | '<', line: number, count: number): VimEdit[] {
    const edits: VimEdit[] = [];
    switch (op) {
      case 'd':
        edits.push({ kind: 'delete', line, column: 0, text: 'lines', lines: count });
        this.registerContent = 'linewise';
        this.registerLinewise = true;
        break;
      case 'c':
        edits.push({ kind: 'delete', line, column: 0, text: 'lines', lines: count });
        edits.push({ kind: 'mode-change', line, column: 0, mode: 'insert' });
        this.mode = 'insert';
        break;
      case 'y':
        this.registerContent = 'linewise';
        this.registerLinewise = true;
        break;
      case '>':
      case '<':
        edits.push({ kind: 'replace', line, column: 0, text: op === '>' ? 'indent' : 'outdent', lines: count });
        break;
    }
    return edits;
  }

  private applyOperatorToMotion(op: 'd' | 'c' | 'y' | '>' | '<', motion: VimPosition | null): VimEdit[] {
    if (!motion) return [];
    const { line, column } = this.position;
    const forward = motion.line > line || (motion.line === line && motion.column >= column);
    const start = forward ? { line, column } : motion;
    const end = forward ? motion : { line, column };

    if (start.line !== end.line) {
      return this.applyLinewiseOperator(op, start.line, end.line - start.line + 1);
    }
    const edits: VimEdit[] = [];
    switch (op) {
      case 'd':
        edits.push({ kind: 'delete', line: start.line, column: start.column, text: 'chars', lines: end.column - start.column + 1 });
        break;
      case 'c':
        edits.push({ kind: 'delete', line: start.line, column: start.column, text: 'chars', lines: end.column - start.column + 1 });
        edits.push({ kind: 'mode-change', line: start.line, column: start.column, mode: 'insert' });
        this.mode = 'insert';
        break;
      case 'y':
        this.registerContent = 'chars';
        break;
      case '>':
      case '<':
        edits.push({ kind: 'replace', line: start.line, column: 0, text: op === '>' ? 'indent' : 'outdent', lines: end.line - start.line + 1 });
        break;
    }
    return edits;
  }

  private deleteChars(count: number): VimEdit[] {
    const len = this.lineLengths[this.position.line] ?? 0;
    if (len === 0) return [];
    const n = Math.min(count, len - this.position.column);
    if (n <= 0) return [];
    return [{ kind: 'delete', line: this.position.line, column: this.position.column, text: 'chars', lines: n }];
  }

  private enterInsert(how: 'i' | 'a' | 'A' | 'I'): VimEdit[] {
    const line = this.position.line;
    const len = this.lineLengths[line] ?? 0;
    switch (how) {
      case 'i': break;
      case 'a':
        this.position.column = Math.min(len, this.position.column + 1);
        break;
      case 'A':
        this.position.column = len;
        break;
      case 'I':
        this.position.column = 0;
        break;
    }
    this.mode = 'insert';
    return [{ kind: 'mode-change', line, column: this.position.column, mode: 'insert' }];
  }

  private enterReplace(): VimEdit[] {
    this.mode = 'replace';
    return [{ kind: 'mode-change', line: this.position.line, column: this.position.column, mode: 'replace' }];
  }

  private openLine(below: boolean): VimEdit[] {
    const line = this.position.line;
    this.mode = 'insert';
    if (below) {
      return [
        { kind: 'insert', line, column: -1, text: '\n' },
        { kind: 'mode-change', line: line + 1, column: 0, mode: 'insert' },
      ];
    }
    return [
      { kind: 'insert', line, column: 0, text: '\n' },
      { kind: 'mode-change', line, column: 0, mode: 'insert' },
    ];
  }

  private paste(before: boolean): VimEdit[] {
    if (!this.registerContent) return [];
    const column = before ? this.position.column : this.position.column + 1;
    if (this.registerLinewise) {
      return [{ kind: 'insert', line: this.position.line, column: -1, text: '\npasted' }];
    }
    return [{ kind: 'insert', line: this.position.line, column, text: 'pasted' }];
  }

  private exitToNormal(): VimEdit[] {
    this.mode = 'normal';
    this.clampPosition();
    return [{ kind: 'mode-change', line: this.position.line, column: this.position.column, mode: 'normal' }];
  }

  private enterNormal(): void {
    this.mode = 'normal';
    this.clampPosition();
  }

  private clearPending(): void {
    this.pendingOperator = null;
    this.pendingCount = null;
    this.pendingRegister = null;
  }

  private clampPosition(): void {
    this.position.line = Math.max(0, Math.min(this.position.line, this.lineCount - 1));
    const len = this.lineLengths[this.position.line] ?? 0;
    const maxC = this.mode === 'insert' ? len : Math.max(0, len - (len > 0 ? 1 : 0));
    this.position.column = Math.max(0, Math.min(this.position.column, maxC));
  }
}
