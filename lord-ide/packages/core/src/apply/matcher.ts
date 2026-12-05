// LORD IDE — Fuzzy AST Edit Matcher (Phase 3.3)
// Search/Replace block matching inspired by Void's Fast Apply and ZCode's
// edit-matchers. LLMs return replace-blocks that are *almost* right — wrong
// indentation, drifted line numbers, smart quotes, missing context lines.
// This matcher finds the intended target anyway.

export interface SearchReplaceBlock {
  search: string;
  replace: string;
}

export interface MatchResult {
  /** 0-based start line (inclusive) of the matched region. */
  startLine: number;
  /** 0-based end line (exclusive) of the matched region. */
  endLine: number;
  /** How the match was found — higher confidence should be applied first. */
  confidence: 'exact' | 'fuzzy' | 'line-trimmed' | 'unique-anchor';
  /** Similiarity score 0..1 for fuzzy matches. */
  score: number;
}

const CONFIDENCE_ORDER: Record<MatchResult['confidence'], number> = {
  exact: 4,
  'line-trimmed': 3,
  fuzzy: 2,
  'unique-anchor': 1,
};

export class ApplyMatcherError extends Error {
  constructor(
    message: string,
    public readonly block: SearchReplaceBlock,
  ) {
    super(message);
    this.name = 'ApplyMatcherError';
  }
}

/** Normalize smart quotes and surrounding whitespace for comparisons. */
function normalize(line: string): string {
  return line
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, '--')
    .trim();
}

/**
 * Extract ```search / ```replace blocks from a streaming LLM response.
 * Tolerates the common variants models emit:
 *   <<<<<<< SEARCH / ======= / >>>>>>> REPLACE
 *   ```search ... ```replace
 *   SEARCH:/REPLACE: markers
 */
export function extractSearchReplaceBlocks(response: string): SearchReplaceBlock[] {
  const blocks: SearchReplaceBlock[] = [];
  const lines = response.split('\n');

  let mode: 'none' | 'search' | 'replace' = 'none';
  let searchLines: string[] = [];
  let replaceLines: string[] = [];

  const flush = () => {
    if (searchLines.length > 0) {
      blocks.push({ search: searchLines.join('\n'), replace: replaceLines.join('\n') });
    }
    searchLines = [];
    replaceLines = [];
    mode = 'none';
  };

  for (const raw of lines) {
    const line = raw.trim();

    // Divider between search and replace
    if (mode === 'search' && /^(={7,}|---+|```replace|>>>>>>> REPLACE|REPLACE:)$/i.test(line)) {
      mode = 'replace';
      continue;
    }
    // Start markers (supports SEARCH/REPLACE and Void ORIGINAL/UPDATED blocks)
    if (/^<{5,}\s*(?:SEARCH|ORIGINAL)$/i.test(line) || /^```search$/i.test(line) || /^SEARCH:$/i.test(line)) {
      flush();
      mode = 'search';
      continue;
    }
    // End markers
    if (/^>{5,}\s*(?:REPLACE|UPDATED)$/i.test(line) || /^```$/i.test(line)) {
      flush();
      continue;
    }

    if (mode === 'search') searchLines.push(raw);
    else if (mode === 'replace') replaceLines.push(raw);
  }
  flush();

  return blocks;
}

/**
 * Find the region in `fileLines` matching a search block. Resolution order:
 *  1. exact line match (after striping a single trailing newline)
 *  2. trimmed-line match (ignores indentation-only drift)
 *  3. fuzzy match (character similarity ≥ 0.7 on the best window)
 *  4. unique-anchor match (first + last search lines appear exactly once)
 */
export function matchSearchBlock(
  fileLines: string[],
  block: SearchReplaceBlock,
  hintLine?: number,
): MatchResult {
  const searchLines = block.search.replace(/\n$/, '').split('\n');
  while (searchLines.length > 0 && searchLines[0] === '') searchLines.shift();
  while (searchLines.length > 0 && searchLines[searchLines.length - 1] === '') searchLines.pop();

  if (searchLines.length === 0) {
    throw new ApplyMatcherError('Empty SEARCH block', block);
  }

  const windowSize = searchLines.length;

  // Pass 0: hint-biased exact match near the hint (streaming Fast Apply)
  if (hintLine !== undefined) {
    const start = Math.max(0, hintLine - windowSize);
    const end = Math.min(fileLines.length, hintLine + windowSize * 2);
    for (let i = start; i + windowSize <= end; i++) {
      if (isExactAt(fileLines, searchLines, i)) {
        return { startLine: i, endLine: i + windowSize, confidence: 'exact', score: 1 };
      }
    }
  }

  // Pass 1: exact match anywhere
  for (let i = 0; i + windowSize <= fileLines.length; i++) {
    if (isExactAt(fileLines, searchLines, i)) {
      return { startLine: i, endLine: i + windowSize, confidence: 'exact', score: 1 };
    }
  }

  // Pass 2: trimmed lines (indentation drift)
  const trimmedSearch = searchLines.map(normalize);
  for (let i = 0; i + windowSize <= fileLines.length; i++) {
    let ok = true;
    for (let j = 0; j < windowSize; j++) {
      if (normalize(fileLines[i + j] ?? '') !== trimmedSearch[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return { startLine: i, endLine: i + windowSize, confidence: 'line-trimmed', score: 0.95 };
  }

  // Pass 3: fuzzy windows
  let best: MatchResult | null = null;
  for (let i = 0; i + windowSize <= fileLines.length || (i === 0 && windowSize > fileLines.length); i++) {
    const window = fileLines.slice(i, i + windowSize);
    const score = windowSimilarity(trimmedSearch, window.map(normalize));
    if (score >= 0.7 && (!best || score > best.score)) {
      best = { startLine: i, endLine: i + windowSize, confidence: 'fuzzy', score };
    }
  }
  if (best) return best;

  // Pass 4: unique anchor (first/last search lines appear exactly once)
  const first = normalize(searchLines[0]!);
  const last = normalize(searchLines[searchLines.length - 1]!);
  const firstMatches: number[] = [];
  const lastMatches: number[] = [];
  for (let i = 0; i < fileLines.length; i++) {
    if (normalize(fileLines[i] ?? '') === first) firstMatches.push(i);
    if (normalize(fileLines[i] ?? '') === last) lastMatches.push(i);
  }
  if (firstMatches.length === 1 && lastMatches.length === 1 && lastMatches[0]! >= firstMatches[0]!) {
    return {
      startLine: firstMatches[0]!,
      endLine: lastMatches[0]! + 1,
      confidence: 'unique-anchor',
      score: 0.5,
    };
  }

  throw new ApplyMatcherError(
    `SEARCH block not found in file (tried exact, trimmed, fuzzy ≥0.7, anchor)`,
    block,
  );
}

/** Indentation of the matched target, detected from its first line. */
export function targetIndentation(fileLines: string[], startLine: number): string {
  const line = fileLines[startLine] ?? '';
  const m = /^([ \t]*)/.exec(line);
  return m ? m[1]! : '';
}

/** Re-indent a replacement block to match the target's indentation. */
export function reindentReplacement(
  replaceText: string,
  searchIndent: string,
  targetIndent: string,
): string {
  if (searchIndent === targetIndent) return replaceText;
  const lines = replaceText.split('\n');
  return lines
    .map((line) => {
      if (line.trim() === '') return line;
      if (searchIndent.length > 0 && line.startsWith(searchIndent)) {
        return targetIndent + line.slice(searchIndent.length);
      }
      return targetIndent + line.trimStart();
    })
    .join('\n');
}

function isExactAt(fileLines: string[], searchLines: string[], at: number): boolean {
  for (let j = 0; j < searchLines.length; j++) {
    if (fileLines[at + j] !== searchLines[j]) return false;
  }
  return true;
}

/** Best-window similarity via per-line max similarity average. */
function windowSimilarity(search: string[], window: string[]): number {
  if (search.length === 0 || window.length === 0) return 0;
  let total = 0;
  for (const sLine of search) {
    let best = 0;
    for (const wLine of window) {
      best = Math.max(best, lineSimilarity(sLine, wLine));
    }
    total += best;
  }
  return total / search.length;
}

/** Character-bigram Dice coefficient — cheap, order-tolerant similarity. */
export function lineSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const ta = a.trim();
  const tb = b.trim();
  if (ta === tb) return 1;
  // Containment: one line embeds the other (model added trailing context).
  // Treat as a strong match so fuzzy windows resolve through drift.
  if (ta.length > 0 && tb.length > 0 && (tb.includes(ta) || ta.includes(tb))) {
    return 0.8;
  }
  if (ta.length < 2 || tb.length < 2) return 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < ta.length - 1; i++) {
    const bg = ta.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < tb.length - 1; i++) {
    const bg = tb.slice(i, i + 2);
    const count = bigramsA.get(bg) ?? 0;
    if (count > 0) {
      bigramsA.set(bg, count - 1);
      overlap++;
    }
  }
  return (2 * overlap) / (ta.length - 1 + tb.length - 1);
}

/** Pick the best result from multiple blocks (used by Slow Apply validation). */
export function bestMatch(candidates: MatchResult[]): MatchResult | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    const conf = CONFIDENCE_ORDER[b.confidence] - CONFIDENCE_ORDER[a.confidence];
    return conf !== 0 ? conf : b.score - a.score;
  })[0] ?? null;
}
