// LORD IDE — Fast / Slow Apply Engine (Phase 3.1, 3.2, 3.10)
// Fast Apply: streaming search/replace blocks applied in <500ms on
// thousand-line files (Void's editCodeService model).
// Slow Apply: full-file rewrite fallback when Fast Apply cannot match.
// Cmd+K Quick Edit: targeted inline edit producing a compact DiffZone.

import type { SearchReplaceBlock, MatchResult } from './matcher.js';
import {
  extractSearchReplaceBlocks,
  matchSearchBlock,
  targetIndentation,
  reindentReplacement,
  ApplyMatcherError,
} from './matcher.js';
import { diffLines, toHunks, type DiffHunk } from './diff.js';
import { LordTextModel } from '../model/index.js';

export interface AppliedEdit {
  block: SearchReplaceBlock;
  match: MatchResult;
  newContent: string;
  durationMs: number;
}

export interface FailedEdit {
  block: SearchReplaceBlock;
  error: string;
}

export interface ApplyResult {
  applied: AppliedEdit[];
  failed: FailedEdit[];
  newContent: string;
  totalDurationMs: number;
  /** Which engine produced the result. */
  engine: 'fast' | 'slow';
}

export interface ApplyOptions {
  /** Bias matching near a recently-edited line (streaming apply). */
  hintLine?: number;
  /** Re-indent replacements to the matched target (default true). */
  autoIndent?: boolean;
  /** Abort early after this many failed blocks. */
  maxFailures?: number;
}

/**
 * Fast Apply — apply streaming SEARCH/REPLACE blocks to file content.
 * Each block is matched with the fuzzy matcher and spliced in. Files of
 * 1,000+ lines apply in single-digit milliseconds because only matched
 * windows are compared, never the whole file.
 */
export function fastApply(
  originalContent: string,
  blocks: SearchReplaceBlock[],
  options: ApplyOptions = {},
): ApplyResult {
  const start = Date.now();
  const autoIndent = options.autoIndent ?? true;

  let lines = originalContent.length === 0 ? [''] : originalContent.split('\n');
  const applied: AppliedEdit[] = [];
  const failed: FailedEdit[] = [];
  // Track how line numbers shift as earlier blocks are applied
  let lineDelta = 0;
  let hint = options.hintLine;

  for (const block of blocks) {
    const blockStart = Date.now();
    try {
      const adjusted = hint !== undefined ? hint + lineDelta : undefined;
      const match = matchSearchBlock(lines, block, adjusted);
      const searchIndent = targetIndentation(lines, match.startLine);
      const replacementText = autoIndent
        ? reindentReplacement(block.replace, searchIndent, searchIndent)
        : block.replace;
      const replacementLines =
        replacementText.length === 0 ? [] : replacementText.split('\n');

      lines = [
        ...lines.slice(0, match.startLine),
        ...replacementLines,
        ...lines.slice(match.endLine),
      ];
      lineDelta += replacementLines.length - (match.endLine - match.startLine);
      // Next block likely lands below this one (models edit top-to-bottom)
      if (hint !== undefined) hint = Math.max(hint, match.startLine);

      applied.push({
        block,
        match,
        newContent: lines.join('\n'),
        durationMs: Date.now() - blockStart,
      });
    } catch (err) {
      failed.push({
        block,
        error: err instanceof Error ? err.message : String(err),
      });
      if (options.maxFailures !== undefined && failed.length >= options.maxFailures) {
        break;
      }
    }
  }

  return {
    applied,
    failed,
    newContent: lines.join('\n'),
    totalDurationMs: Date.now() - start,
    engine: 'fast',
  };
}

/** Parse blocks from an LLM response and Fast Apply them in one call. */
export function applyFromResponse(
  originalContent: string,
  llmResponse: string,
  options: ApplyOptions = {},
): ApplyResult {
  return fastApply(originalContent, extractSearchReplaceBlocks(llmResponse), options);
}

export interface SlowApplyResult {
  newContent: string;
  hunks: DiffHunk[];
  durationMs: number;
}

/**
 * Slow Apply — the model returns the complete rewritten file (Void's fallback
 * when search blocks won't match). Computes hunks so the DiffZone can show a
 * compact review instead of the whole file.
 */
export function slowApply(originalContent: string, rewrittenContent: string): SlowApplyResult {
  const start = Date.now();
  const diff = diffLines(originalContent, rewrittenContent);
  return {
    newContent: rewrittenContent,
    hunks: toHunks(diff, 3),
    durationMs: Date.now() - start,
  };
}

// ─── DiffZone (Phase 3.4) ─────────────────────────────────────────────────────

export type DiffZoneState = 'pending' | 'accepted' | 'rejected';

export interface DiffZoneHunk extends DiffHunk {
  state: DiffZoneState;
}

export interface DiffZoneSnapshot {
  id: string;
  uri: string;
  hunks: DiffZoneHunk[];
  added: number;
  removed: number;
  acceptedCount: number;
  rejectedCount: number;
  isFullyResolved: boolean;
}

/**
 * A DiffZone tracks a proposed edit as per-hunk accept/reject decisions.
 * The renderer (packages/ui/diff) draws red/green lines from `hunks`;
 * acceptance splices only approved hunks into the model.
 */
export class DiffZone {
  private readonly hunkStates: DiffZoneState[];

  constructor(
    public readonly id: string,
    public readonly uri: string,
    public readonly originalContent: string,
    public readonly proposedContent: string,
    contextLines = 3,
  ) {
    const diff = diffLines(originalContent, proposedContent);
    this.hunkCount = toHunks(diff, contextLines).length;
    this.hunkStates = new Array(this.hunkCount).fill('pending');
    this.hunks = toHunks(diff, contextLines);
  }

  public readonly hunkCount: number;
  public readonly hunks: DiffHunk[];

  public acceptHunk(index: number): void {
    if (index >= 0 && index < this.hunkStates.length) this.hunkStates[index] = 'accepted';
  }

  public rejectHunk(index: number): void {
    if (index >= 0 && index < this.hunkStates.length) this.hunkStates[index] = 'rejected';
  }

  public acceptAll(): void {
    for (let i = 0; i < this.hunkStates.length; i++) this.hunkStates[i] = 'accepted';
  }

  public rejectAll(): void {
    for (let i = 0; i < this.hunkStates.length; i++) this.hunkStates[i] = 'rejected';
  }

  public stateOf(index: number): DiffZoneState {
    return this.hunkStates[index] ?? 'pending';
  }

  public get isFullyResolved(): boolean {
    return this.hunkStates.every((s) => s !== 'pending');
  }

  public get acceptedCount(): number {
    return this.hunkStates.filter((s) => s === 'accepted').length;
  }

  public get rejectedCount(): number {
    return this.hunkStates.filter((s) => s === 'rejected').length;
  }

  /**
   * Materialize the content after resolving every hunk. Accepted hunks come
   * from the proposal; rejected hunks keep original lines.
   */
  public resolve(): string {
    if (!this.isFullyResolved) {
      throw new Error('DiffZone has pending hunks — accept or reject them first');
    }
    if (this.acceptedCount === this.hunkStates.length) return this.proposedContent;
    if (this.rejectedCount === this.hunkStates.length) return this.originalContent;

    // Stitch: apply accepted hunks' new lines, rejected hunks' old lines.
    const origLines = this.originalContent.split('\n');
    const propLines = this.proposedContent.split('\n');
    const out: string[] = [];
    let oldPos = 0;
    let newPos = 0;

    for (let h = 0; h < this.hunks.length; h++) {
      const hunk = this.hunks[h]!;
      const accepted = this.hunkStates[h] === 'accepted';

      // Context lines before the change region
      const unchangedBefore = hunk.oldStart - oldPos;
      for (let i = 0; i < unchangedBefore; i++) out.push(origLines[oldPos + i]!);
      oldPos += unchangedBefore;
      newPos += unchangedBefore;

      if (accepted) {
        const changeLen = hunk.newLines;
        // Copy the changed region from the proposal
        const sameLines = hunk.lines.filter((l) => l.type === 'same').length;
        const beforeChange = hunk.lines.findIndex((l) => l.type !== 'same');
        const ctxBefore = beforeChange >= 0 ? beforeChange : hunk.lines.length - sameLines;
        for (let i = 0; i < ctxBefore; i++) out.push(propLines[newPos + i]!);
        newPos += ctxBefore;
        // Emit add lines only (context was already emitted)
        for (const l of hunk.lines) {
          if (l.type === 'add') out.push(l.text);
        }
        newPos += changeLen - ctxBefore;
        oldPos += hunk.oldLines;
      } else {
        for (const l of hunk.lines) {
          if (l.type === 'del' || l.type === 'same') out.push(l.text);
        }
        oldPos += hunk.oldLines;
        newPos += hunk.newLines;
      }
    }
    // Tail beyond the last hunk
    while (oldPos < origLines.length) out.push(origLines[oldPos++]!);

    return out.join('\n');
  }

  public snapshot(): DiffZoneSnapshot {
    const stats = { added: 0, removed: 0 };
    for (const hunk of this.hunks) {
      for (const line of hunk.lines) {
        if (line.type === 'add') stats.added++;
        else if (line.type === 'del') stats.removed++;
      }
    }
    return {
      id: this.id,
      uri: this.uri,
      hunks: this.hunks.map((h, i) => ({ ...h, state: this.stateOf(i) })),
      added: stats.added,
      removed: stats.removed,
      acceptedCount: this.acceptedCount,
      rejectedCount: this.rejectedCount,
      isFullyResolved: this.isFullyResolved,
    };
  }
}

/** Create a DiffZone on a live model (Cmd+K quick edit path). */
export function createQuickEditDiffZone(
  model: LordTextModel,
  id: string,
  proposedContent: string,
): DiffZone {
  return new DiffZone(id, model.uri.path, model.content, proposedContent, 2);
}
