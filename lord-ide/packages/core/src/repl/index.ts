// LORD IDE — Live REPL Host (Phase 4.6, 4.7)
// Interactive evaluation for Node, Python and R sessions with a shared
// key-value "polyglot bridge" so objects produced in one language can be
// consumed in another (RStudio's reticulate pattern). Execution is
// host-mediated: the REPL core tracks state, variables, and history; the
// platform adapter (Electron main, TUI, web) supplies the actual evaluator.

export interface ReplVariable {
  name: string;
  /** Language the value was produced in. */
  origin: 'node' | 'python' | 'r' | 'shared';
  /** JSON-safe rendering of the value for the Environment pane. */
  preview: string;
  typeName: string;
  /** Structured value when serializable (polyglot bridge payload). */
  value?: unknown;
  updatedAt: number;
}

export interface ReplResult {
  ok: boolean;
  output: string;
  error?: string;
  /** Variables created/updated by this evaluation. */
  mutated: string[];
  durationMs: number;
  /** Execution ordinal for the prompt (In [n]:). */
  executionCount: number;
}

export interface ReplEvaluatorContext {
  setVariable: (name: string, value: unknown, typeName: string) => void;
  getVariable: (name: string) => ReplVariable | undefined;
  listVariables: () => ReplVariable[];
  emit: (text: string) => void;
}

export interface ReplEvaluator {
  /** Evaluate code, writing variables via the bridge callback. */
  evaluate(
    code: string,
    ctx: ReplEvaluatorContext,
  ): { output: string; error?: string; mutated?: string[] };
}

export class ReplSession {
  public readonly language: ReplVariable['origin'];
  public readonly history: Array<{ code: string; result: ReplResult }> = [];
  private readonly variables = new Map<string, ReplVariable>();
  private executionCount = 0;
  private readonly listeners = new Set<(session: ReplSession) => void>();

  constructor(
    language: ReplVariable['origin'],
    private readonly evaluator: ReplEvaluator,
    /** Shared polyglot bridge — pass the same object across sessions. */
    public readonly bridge: Map<string, ReplVariable> = new Map(),
  ) {
    this.language = language;
  }

  public get variableList(): ReplVariable[] {
    return [...this.variables.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  public getVariable(name: string): ReplVariable | undefined {
    return this.variables.get(name);
  }

  public async evaluate(code: string): Promise<ReplResult> {
    const start = Date.now();
    this.executionCount++;
    const mutated = new Set<string>();

    const ctx = {
      setVariable: (name: string, value: unknown, typeName: string) => {
        const v: ReplVariable = {
          name,
          origin: this.language,
          preview: previewValue(value),
          typeName,
          value: isJsonSafe(value) ? value : undefined,
          updatedAt: Date.now(),
        };
        this.variables.set(name, v);
        // Polyglot bridge: publish to shared namespace
        this.bridge.set(`${this.language}:${name}`, v);
        mutated.add(name);
      },
      getVariable: (name: string) =>
        this.variables.get(name) ?? this.bridge.get(`${this.language}:${name}`),
      listVariables: () => this.variableList,
      emit: () => {},
    };

    let result: ReplResult;
    try {
      const out = this.evaluator.evaluate(code, ctx);
      result = {
        ok: !out.error,
        output: out.output,
        ...(out.error !== undefined ? { error: out.error } : {}),
        mutated: [...mutated],
        durationMs: Date.now() - start,
        executionCount: this.executionCount,
      };
    } catch (err) {
      result = {
        ok: false,
        output: '',
        error: err instanceof Error ? err.message : String(err),
        mutated: [],
        durationMs: Date.now() - start,
        executionCount: this.executionCount,
      };
    }

    this.history.push({ code, result });
    if (this.history.length > 500) this.history.shift();
    this.notify();
    return result;
  }

  /** Import a variable from another session through the polyglot bridge. */
  public importVariable(name: string, from: ReplVariable['origin']): boolean {
    const v = this.bridge.get(`${from}:${name}`);
    if (!v) return false;
    this.variables.set(name, { ...v, origin: from, updatedAt: Date.now() });
    this.notify();
    return true;
  }

  public clearVariables(): void {
    this.variables.clear();
    this.notify();
  }

  public onChange(listener: (session: ReplSession) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l(this);
  }
}

/** The REPL host owns sessions per language and the shared bridge. */
export class ReplHost {
  public readonly bridge = new Map<string, ReplVariable>();
  private readonly sessions = new Map<ReplVariable['origin'], ReplSession>();

  public createSession(
    language: ReplVariable['origin'],
    evaluator: ReplEvaluator,
  ): ReplSession {
    const existing = this.sessions.get(language);
    if (existing) return existing;
    const session = new ReplSession(language, evaluator, this.bridge);
    this.sessions.set(language, session);
    return session;
  }

  public getSession(language: ReplVariable['origin']): ReplSession | undefined {
    return this.sessions.get(language);
  }

  public listSessions(): ReplSession[] {
    return [...this.sessions.values()];
  }

  public dispose(): void {
    this.sessions.clear();
    this.bridge.clear();
  }
}

// ─── Built-in evaluators ──────────────────────────────────────────────────────

/**
 * Safe JS evaluator for the Node REPL (no require/import/process/eval).
 * Existing session variables are injected as function parameters so code
 * like `answer * 2` resolves; new `const/let/var` declarations are captured
 * by an in-scope epilogue that publishes them to the session and the
 * polyglot bridge. Expressions are evaluated first so their value becomes
 * the REPL result (bound to `_`).
 */
export function createNodeEvaluator(): ReplEvaluator {
  return {
    evaluate: (code, ctx) => {
      const Forbidden = /\b(require|import|process|globalThis|eval|Function|fetch)\b/;
      if (Forbidden.test(code)) {
        return { output: '', error: 'Blocked for sandbox safety: require/import/process/eval/Function/fetch' };
      }

      const declared = [...code.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g)].map((m) => m[1]!);
      const available = ctx.listVariables().map((v) => v.name);
      const paramNames = [...new Set(available)].filter(
        (n) => !declared.includes(n) && /^[A-Za-z_$][\w$]*$/.test(n),
      );
      const paramValues = paramNames.map((n) => ctx.getVariable(n)?.value);
      const captured: string[] = [];

      const setMulti = (vars: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(vars)) {
          if (v === undefined) continue;
          ctx.setVariable(k, v, typeof v);
          captured.push(k);
        }
      };

      let result: unknown;

      // Pass 1: expression mode (`answer * 2` → value)
      let ranAsExpression = false;
      try {
        // eslint-disable-next-line no-new-func
        const fn = new Function(
          ...paramNames,
          '__ctx',
          '__setMulti',
          `"use strict"; return (${code});`,
        );
        result = fn(...paramValues, ctx, setMulti);
        ranAsExpression = true;
      } catch {
        /* not a bare expression — fall through */
      }

      // Pass 2: statement mode with declaration-capture epilogue
      if (!ranAsExpression) {
        const epilogue =
          declared.length > 0
            ? `;__setMulti({ ${declared
                .map((n) => `${JSON.stringify(n)}: typeof ${n} === 'undefined' ? undefined : ${n}`)
                .join(', ')} });`
            : '';
        try {
          // eslint-disable-next-line no-new-func
          const fn = new Function(
            ...paramNames,
            '__ctx',
            '__setMulti',
            `"use strict";\n${code}\n${epilogue}`,
          );
          result = fn(...paramValues, ctx, setMulti);
        } catch (err) {
          return { output: '', error: err instanceof Error ? err.message : String(err), mutated: captured };
        }
      }

      if (result !== undefined) {
        ctx.setVariable('_', result, typeof result);
        return { output: formatValue(result), mutated: captured };
      }
      return { output: '', mutated: captured };
    },
  };
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function previewValue(value: unknown): string {
  const s = formatValue(value);
  return s.length > 120 ? s.slice(0, 117) + '…' : s;
}

function isJsonSafe(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (['string', 'number', 'boolean'].includes(typeof value)) return true;
  if (Array.isArray(value)) return value.every(isJsonSafe);
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).every(isJsonSafe);
  }
  return false;
}

// ─── Environment/Variable Explorer models (Phase 4.3) ─────────────────────────

export interface EnvPaneRow {
  name: string;
  typeName: string;
  preview: string;
  origin: string;
  ageMs: number;
}

/** Build rows for the Environment/Variable Explorer pane. */
export function envPaneRows(session: ReplSession, now = Date.now()): EnvPaneRow[] {
  return session.variableList.map((v) => ({
    name: v.name,
    typeName: v.typeName,
    preview: v.preview,
    origin: v.origin,
    ageMs: now - v.updatedAt,
  }));
}

// ─── Data Viewer models (Phase 4.2) ──────────────────────────────────────────

export interface DataFrameColumn {
  name: string;
  type: 'number' | 'string' | 'boolean' | 'date' | 'unknown';
}

export interface DataFrameView {
  columns: DataFrameColumn[];
  rows: unknown[][];
  totalRows: number;
  /** Optional per-column sparkline histogram buckets (RStudio data viewer). */
  sparklines?: Array<{ column: string; buckets: number[]; min: number; max: number }>;
}

/**
 * Parse delimited text (CSV/TSV) into a DataFrameView for the interactive
 * Data Viewer grid. Handles quoted fields and infers column types.
 */
export function parseDelimited(text: string, delimiter = ','): DataFrameView {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);

  if (rows.length === 0) {
    return { columns: [], rows: [], totalRows: 0 };
  }

  const header = rows[0]!.map((h, i) => h.trim() || `column${i + 1}`);
  const dataRows = rows.slice(1);

  const columns: DataFrameColumn[] = header.map((name, colIdx) => {
    const sample = dataRows.slice(0, 50).map((r) => r[colIdx] ?? '');
    const numeric = sample.filter((s) => s !== '').every((s) => /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s));
    const boolean = sample.filter((s) => s !== '').every((s) => ['true', 'false', 'TRUE', 'FALSE', '0', '1'].includes(s));
    const dateish = sample.filter((s) => s !== '').every((s) => !Number.isNaN(Date.parse(s)) && /\d{4}-\d{2}-\d{2}/.test(s));
    const type: DataFrameColumn['type'] = numeric
      ? 'number'
      : boolean
        ? 'boolean'
        : dateish
          ? 'date'
          : 'string';
    return { name, type };
  });

  const typedRows = dataRows.map((r) =>
    r.map((cell, colIdx) => {
      const t = columns[colIdx]!.type;
      if (t === 'number') return cell === '' ? null : parseFloat(cell);
      if (t === 'boolean') return ['true', 'TRUE', '1'].includes(cell);
      return cell;
    }),
  );

  return {
    columns,
    rows: typedRows,
    totalRows: typedRows.length,
    sparklines: columns
      .filter((c) => c.type === 'number')
      .map((c) => sparklineFor(typedRows, columns.indexOf(c), c.name)),
  };
}

function sparklineFor(rows: unknown[][], colIdx: number, column: string) {
  const values = rows.map((r) => r[colIdx]).filter((v): v is number => typeof v === 'number');
  const buckets = new Array(16).fill(0);
  if (values.length === 0) return { column, buckets, min: 0, max: 0 };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  for (const v of values) {
    const idx = Math.min(buckets.length - 1, Math.floor(((v - min) / span) * buckets.length));
    buckets[idx]!++;
  }
  return { column, buckets, min, max };
}

/** Sort/filter operations for the Data Viewer grid. */
export function sortRows(
  view: DataFrameView,
  columnIndex: number,
  direction: 'asc' | 'desc',
): unknown[][] {
  const sorted = [...view.rows].sort((a, b) => {
    const av = a[columnIndex];
    const bv = b[columnIndex];
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return av - bv;
    return String(av).localeCompare(String(bv));
  });
  return direction === 'desc' ? sorted.reverse() : sorted;
}

export function filterRows(view: DataFrameView, columnIndex: number, query: string): unknown[][] {
  const q = query.toLowerCase();
  if (!q) return view.rows;
  return view.rows.filter((row) => String(row[columnIndex] ?? '').toLowerCase().includes(q));
}

// ─── Tabular file preview (Phase 4.9) ─────────────────────────────────────────

export function previewTableForFile(fileName: string, content: string): DataFrameView | null {
  const ext = fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'csv') return parseDelimited(content, ',');
  if (ext === 'tsv') return parseDelimited(content, '\t');
  if (ext === 'json') {
    try {
      const parsed = JSON.parse(content) as unknown[];
      if (!Array.isArray(parsed) || parsed.length === 0 || typeof parsed[0] !== 'object') return null;
      const keys = [...new Set(parsed.flatMap((o) => Object.keys(o as object)))];
      return {
        columns: keys.map((k) => ({ name: k, type: 'unknown' as const })),
        rows: parsed.map((o) => keys.map((k) => (o as Record<string, unknown>)[k] ?? null)),
        totalRows: parsed.length,
      };
    } catch {
      return null;
    }
  }
  return null; // parquet handled by the binary adapter in the desktop shell
}

// ─── Database browser models (Phase 4.8) ─────────────────────────────────────

export type DatabaseFlavor = 'postgres' | 'mysql' | 'sqlite' | 'mongodb' | 'redis';

export interface DatabaseConnection {
  id: string;
  name: string;
  flavor: DatabaseFlavor;
  host: string;
  port: number;
  database: string;
  /** Credentials come from config/env — never hardcoded. */
  user?: string;
  passwordEnvVar?: string;
}

export interface TableSchema {
  name: string;
  kind: 'table' | 'view' | 'materialized-view';
  columns: Array<{ name: string; dataType: string; nullable: boolean; primaryKey: boolean }>;
  rowCount?: number;
}

export interface QueryResult {
  columns: string[];
  rows: unknown[][];
  rowCount: number;
  durationMs: number;
  error?: string;
}

/** Read-only query guard: refuses non-SELECT statements unless allowed. */
export function assertReadOnlyQuery(sql: string, allowWrites = false): void {
  if (allowWrites) return;
  const normalized = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().toLowerCase();
  const forbidden = /\b(insert|update|delete|drop|alter|truncate|create|grant|revoke)\b/;
  if (forbidden.test(normalized)) {
    throw new Error('Read-only connection: write statements are blocked. Enable write mode to run this.');
  }
  if (!/^(select|with|explain|show|describe|pragma)/.test(normalized)) {
    throw new Error('Only SELECT/WITH/EXPLAIN statements are allowed on read-only connections');
  }
}
