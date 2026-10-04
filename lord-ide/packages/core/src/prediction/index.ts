// LORD IDE — Edit Prediction (Phase 3.5)
// Zed-inspired predictive next-edit engine. Learns from recent change vectors
// (edit locations + content similarity) to propose where the user will edit
// next and with what text. Fully offline/heuristic; pluggable LLM predictor
// can be registered for higher acceptance rates.

import { lineSimilarity } from '../apply/matcher.js';

export interface EditEvent {
  /** 0-based line where an edit occurred. */
  line: number;
  timestamp: number;
  textBefore: string;
  textAfter: string;
}

export interface EditPrediction {
  line: number;
  confidence: number;
  rationale: string;
  /** Optional suggested replacement text for the predicted line. */
  suggestedText?: string;
}

export interface PredictionContext {
  /** Full file lines at prediction time. */
  lines: string[];
  /** Cursor line (0-based). */
  cursorLine: number;
  /** Recent edit events in this file (oldest first). */
  recentEdits: EditEvent[];
}

export interface PredictionOptions {
  /** Weight recent edits by recency (default: exponential, half-life 5 edits). */
  recencyHalfLife?: number;
  /** Suppress predictions below this confidence (default 0.25). */
  minConfidence?: number;
  /** Max predictions returned (default 3). */
  maxPredictions?: number;
  /** Optional custom predictor (LLM-backed) consulted before heuristics. */
  customPredictor?: (ctx: PredictionContext) => EditPrediction[] | Promise<EditPrediction[]>;
}

/**
 * The prediction engine. Feed every applied edit via `recordEdit`, then call
 * `predict` on cursor movement to get ranked next-edit suggestions.
 */
export class EditPredictionEngine {
  private readonly history = new Map<string, EditEvent[]>();
  private readonly maxHistoryPerFile = 50;

  public recordEdit(fileKey: string, event: EditEvent): void {
    const list = this.history.get(fileKey) ?? [];
    list.push(event);
    if (list.length > this.maxHistoryPerFile) list.shift();
    this.history.set(fileKey, list);
  }

  public clearHistory(fileKey?: string): void {
    if (fileKey) this.history.delete(fileKey);
    else this.history.clear();
  }

  public async predict(
    fileKey: string,
    ctx: PredictionContext,
    options: PredictionOptions = {},
  ): Promise<EditPrediction[]> {
    if (options.customPredictor) {
      const custom = await options.customPredictor(ctx);
      if (custom.length > 0) return custom.slice(0, options.maxPredictions ?? 3);
    }

    const halfLife = options.recencyHalfLife ?? 5;
    const minConfidence = options.minConfidence ?? 0.25;
    const max = options.maxPredictions ?? 3;

    const edits = this.history.get(fileKey) ?? [];
    if (edits.length === 0) return [];

    // Signal 1: spatial locality — edits cluster (top of file → nearby next)
    // Signal 2: content similarity — lines similar to recently edited text
    // Signal 3: recency — newest edits predict the immediate next edit
    const scores = new Map<number, { score: number; why: string[] }>();

    const recent = edits.slice(-Math.min(edits.length, 10));
    recent.forEach((edit, idx) => {
      const recencyWeight = Math.pow(0.5, (recent.length - 1 - idx) / halfLife);
      const changed =
        edit.textAfter !== edit.textBefore && (edit.textBefore !== '' || edit.textAfter !== '');

      // Locality around each recent edit
      const spread = 6;
      for (let line = Math.max(0, edit.line - spread); line <= edit.line + spread; line++) {
        if (line >= ctx.lines.length) break;
        const distance = Math.abs(line - edit.line);
        const locality = Math.exp(-distance / 3) * (changed ? 1 : 0.4);
        const entry = scores.get(line) ?? { score: 0, why: [] };
        const add = locality * recencyWeight * 0.5;
        if (add > 0.05) {
          entry.score += add;
          if (!entry.why.includes('near recent edit')) entry.why.push('near recent edit');
          scores.set(line, entry);
        }
      }

      // Content similarity to edited lines
      const afterText = edit.textAfter.trim();
      if (afterText.length > 4) {
        for (let line = 0; line < ctx.lines.length; line++) {
          if (Math.abs(line - edit.line) <= 2) continue; // already covered by locality
          const sim = lineSimilarity(afterText, ctx.lines[line]!.trim());
          if (sim > 0.55) {
            const entry = scores.get(line) ?? { score: 0, why: [] };
            entry.score += (sim - 0.55) * recencyWeight * 0.8;
            if (!entry.why.includes('similar to recent edit')) entry.why.push('similar to recent edit');
            scores.set(line, entry);
          }
        }
      }
    });

    // Small cursor-proximity nudge
    for (const [line, entry] of scores) {
      const d = Math.abs(line - ctx.cursorLine);
      if (d <= 3) entry.score += 0.1;
    }

    return [...scores.entries()]
      .map(([line, { score, why }]) => ({
        line,
        confidence: Math.min(0.99, score),
        rationale: why.join(', '),
      }))
      .filter((p) => p.confidence >= minConfidence)
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, max);
  }
}
