// LORD IDE — Refactoring & Inspections (Phase 3.6, 3.7)
// IntelliJ-inspired project-wide semantic refactoring and proactive code
// inspections. Language-aware enough for TS/JS/Python/py-like C-likes via a
// shared word-boundary engine; each language gets tuned identifier rules.

export interface FileRefactorInput {
  path: string;
  content: string;
}

export interface FileRefactorResult {
  path: string;
  content: string;
  /** Number of occurrences replaced. */
  occurrences: number;
  /** 0-based line numbers that changed. */
  changedLines: number[];
}

export interface RenameOptions {
  /** Treat match as declaration-only (e.g. `function NAME`, `class NAME`). */
  declarationsOnly?: boolean;
  /** Extra word characters (default: [A-Za-z0-9_$]). */
  wordChars?: string;
}

/**
 * Rename an identifier across file contents using word-boundary matching.
 * Skips strings and comments with a lightweight scanner — a full AST is not
 * required for identifier-safe renames of word tokens.
 */
export function renameSymbol(
  file: FileRefactorInput,
  from: string,
  to: string,
  options: RenameOptions = {},
): FileRefactorResult {
  if (!from || !to) throw new Error('renameSymbol: from/to are required');
  if (from === to) {
    return { path: file.path, content: file.content, occurrences: 0, changedLines: [] };
  }

  const wordChars = options.wordChars ?? 'A-Za-z0-9_$';
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const declPrefix = options.declarationsOnly
    ? `(?:(?:function|class|interface|type|enum|const|let|var|def|struct|impl|trait)\\s+)`
    : '';
  const pattern = new RegExp(
    `(^|[^${wordChars}])(${declPrefix})(${escaped})(?![${wordChars}])`,
    'g',
  );

  const lines = file.content.split('\n');
  const changedLines: number[] = [];
  let occurrences = 0;

  const outLines = lines.map((line, idx) => {
    if (!line.includes(from)) return line;
    const { code, segments } = splitCodeAndRest(line);
    let replaced = 0;
    const newCode = code.replace(pattern, (_m, pre: string, decl: string, ident: string) => {
      replaced++;
      return `${pre}${decl}${to}`;
    });

    if (replaced === 0) return line;
    occurrences += replaced;
    changedLines.push(idx);

    // Rebuild the line: replaced code segments + untouched string/comment parts
    let result = '';
    let lastEnd = 0;
    for (const seg of segments) {
      const slice = code.slice(lastEnd, seg.start);
      result += applyToSlice(slice, pattern, to) + seg.text;
      lastEnd = seg.end;
    }
    result += applyToSlice(code.slice(lastEnd), pattern, to);
    return result || newCode;

    function applyToSlice(slice: string, pat: RegExp, replacement: string): string {
      return slice.replace(pat, (_m, pre: string, decl: string) => `${pre}${decl}${replacement}`);
    }
  });

  return {
    path: file.path,
    content: outLines.join('\n'),
    occurrences,
    changedLines,
  };
}

/** Lightweight scanner: splits a line into code part + trailing string/comment. */
function splitCodeAndRest(line: string): { code: string; segments: Array<{ start: number; end: number; text: string }> } {
  const segments: Array<{ start: number; end: number; text: string }> = [];
  let inString: string | null = null;
  let stringStart = -1;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    const prev = i > 0 ? line[i - 1]! : '';

    if (inString) {
      if (ch === inString && prev !== '\\') {
        segments.push({ start: stringStart, end: i + 1, text: line.slice(stringStart, i + 1) });
        inString = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inString = ch;
      stringStart = i;
      continue;
    }
    // Comment starts — everything after is non-code
    if (ch === '/' && line[i + 1] === '/') {
      segments.push({ start: i, end: line.length, text: line.slice(i) });
      break;
    }
    if (ch === '#' && /^\s*#/.test(line.trimStart())) {
      segments.push({ start: i, end: line.length, text: line.slice(i) });
      break;
    }
  }

  if (inString && stringStart >= 0) {
    segments.push({ start: stringStart, end: line.length, text: line.slice(stringStart) });
  }

  // Build code string with masked-out segments
  const chars = [...line];
  for (const seg of segments) {
    for (let i = seg.start; i < seg.end; i++) chars[i] = '\u0000';
  }
  return { code: chars.join(''), segments };
}

// ─── Inspections (Phase 3.7) ──────────────────────────────────────────────────

export type InspectionSeverity = 'info' | 'warning' | 'error';

export interface Inspection {
  path: string;
  line: number; // 0-based
  column: number; // 0-based
  severity: InspectionSeverity;
  code: string;
  message: string;
  /** Optional auto-fix replacement for the line. */
  quickFix?: string;
}

export interface InspectionRule {
  code: string;
  severity: InspectionSeverity;
  message: string;
  /** Return the column if this line violates the rule, else -1. */
  check: (line: string, lineNumber: number, path: string) => number;
  /** Optional replacement line for the quick fix. */
  fix?: (line: string) => string;
}

/** Built-in inspection rules tuned for the sources in this repo. */
export const BUILTIN_INSPECTION_RULES: InspectionRule[] = [
  {
    code: 'lord/trailing-whitespace',
    severity: 'info',
    message: 'Trailing whitespace',
    check: (line) => (/\s+$/.test(line) && line.trim().length > 0 ? line.length - 1 : -1),
    fix: (line) => line.replace(/\s+$/, ''),
  },
  {
    code: 'lord/no-debugger',
    severity: 'error',
    message: '`debugger` statement left in code',
    check: (line) => {
      const idx = line.search(/\bdebugger\b/);
      return idx >= 0 && !line.slice(0, idx).includes('//') ? idx : -1;
    },
  },
  {
    code: 'lord/no-console-log',
    severity: 'warning',
    message: 'console.log left in code — use a logger',
    check: (line) => {
      const idx = line.indexOf('console.log');
      return idx >= 0 && !line.slice(Math.max(0, idx - 2), idx).includes('//') ? idx : -1;
    },
    fix: (line) => line.replace(/console\.log\(/, 'logger.debug('),
  },
  {
    code: 'lord/loose-equality',
    severity: 'warning',
    message: 'Prefer strict equality (=== / !==)',
    check: (line) => {
      if (line.includes('//')) return -1;
      const m = /[^=!<>]==[^=]/.exec(line) ?? /![=]=[^=]/.exec(line);
      return m ? m.index : -1;
    },
  },
  {
    code: 'lord/empty-catch',
    severity: 'warning',
    message: 'Empty catch block swallows errors',
    check: (line) => (/catch\s*\([^)]*\)\s*\{\s*\}/.test(line) ? line.indexOf('catch') : -1),
  },
  {
    code: 'lord/todo-comment',
    severity: 'info',
    message: 'Unresolved TODO',
    check: (line) => (/\b(TODO|FIXME|HACK)\b/.test(line) ? line.search(/\b(TODO|FIXME|HACK)\b/) : -1),
  },
  {
    code: 'lord/long-line',
    severity: 'info',
    message: 'Line exceeds 140 characters',
    check: (line) => (line.length > 140 ? 140 : -1),
  },
  {
    code: 'lord/hardcoded-secret',
    severity: 'error',
    message: 'Possible hardcoded secret — use environment variables',
    check: (line) => {
      const m = /(api[_-]?key|secret|password|token)\s*[:=]\s*['"][A-Za-z0-9+/_-]{16,}['"]/i.exec(line);
      return m ? m.index : -1;
    },
  },
];

/** Inspect a single file with the given rules (defaults to all built-ins). */
export function inspectFile(
  file: FileRefactorInput,
  rules: InspectionRule[] = BUILTIN_INSPECTION_RULES,
): Inspection[] {
  const findings: Inspection[] = [];
  const lines = file.content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    for (const rule of rules) {
      const column = rule.check(line, i, file.path);
      if (column >= 0) {
        const quickFix = rule.fix ? rule.fix(line) : undefined;
        findings.push({
          path: file.path,
          line: i,
          column,
          severity: rule.severity,
          code: rule.code,
          message: rule.message,
          ...(quickFix !== undefined ? { quickFix } : {}),
        });
      }
    }
  }
  return findings;
}

/** Inspect many files, sorted by severity then location. */
export function inspectProject(
  files: FileRefactorInput[],
  rules: InspectionRule[] = BUILTIN_INSPECTION_RULES,
): Inspection[] {
  const severityRank: Record<InspectionSeverity, number> = { error: 0, warning: 1, info: 2 };
  return files
    .flatMap((f) => inspectFile(f, rules))
    .sort(
      (a, b) =>
        severityRank[a.severity] - severityRank[b.severity] ||
        a.path.localeCompare(b.path) ||
        a.line - b.line,
    );
}
