// LORD IDE — Unified URI & Model System (Phase 1.4)
// Inspired by Void's `voidModelService` and VS Code's ITextModel/ICodeEditor
// separation. Every editor surface (desktop, web, TUI) addresses documents
// through `LordUri` and shares one `LordModelService`.

/** URI schemes LORD understands. */
export type LordUriScheme =
  | 'file' // workspace files on disk
  | 'untitled' // in-memory scratch buffers
  | 'lord-diff' // DiffZone virtual documents (Phase 3)
  | 'lord-notebook' // notebook cells (Phase 4)
  | 'lord-remote'; // remote SSH workspaces (Phase 6)

/** A parsed LORD URI. Immutable — use `withX()` helpers to derive. */
export interface LordUri {
  scheme: LordUriScheme;
  /** Path portion, always forward-slash separated, no trailing slash. */
  path: string;
  /** Optional fragment (e.g. notebook cell id or git ref). */
  fragment?: string;
}

/** Parse a string into a `LordUri`. Throws on malformed input. */
export function parseUri(input: string): LordUri {
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^#]*)(?:#(.*))?$/i.exec(input);
  if (!match) {
    throw new Error(`Invalid LORD URI: ${input}`);
  }
  const scheme = match[1]!.toLowerCase() as LordUriScheme;
  let path = decodeURIComponent(match[2] ?? '');
  if (scheme === 'file' && /^\/[a-zA-Z]:/.test(path)) {
    // VS Code-style file:///c%3A/... — normalize drive letter slashes
    path = path.slice(1);
  }
  while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  const uri: LordUri = { scheme, path };
  if (match[3]) uri.fragment = decodeURIComponent(match[3]);
  return uri;
}

/** Serialize a `LordUri` back to its string form. */
export function uriToString(uri: LordUri): string {
  const frag = uri.fragment ? `#${encodeURIComponent(uri.fragment)}` : '';
  return `${uri.scheme}://${uri.path}${frag}`;
}

/** Canonical string used as a Map key — normalizes case on Windows paths. */
export function uriKey(uri: LordUri): string {
  const p =
    uri.scheme === 'file' && /^[a-zA-Z]:/.test(uri.path)
      ? uri.path[0]!.toLowerCase() + uri.path.slice(1)
      : uri.path;
  const { fragment, ...rest } = uri;
  return uriToString({ ...rest, path: p }) + (fragment ? `#${fragment}` : '');
}

/** File name (last path segment) of a URI. */
export function uriBasename(uri: LordUri): string {
  const idx = uri.path.lastIndexOf('/');
  return idx >= 0 ? uri.path.slice(idx + 1) : uri.path;
}

/** Directory portion of a URI's path (without trailing slash). */
export function uriDirname(uri: LordUri): string {
  const idx = uri.path.lastIndexOf('/');
  return idx > 0 ? uri.path.slice(0, idx) : uri.path;
}

/** Infer a language id from a file name. */
export function languageIdForFileName(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    mjs: 'javascript', cjs: 'javascript', json: 'json', jsonc: 'json',
    md: 'markdown', mdx: 'markdown', css: 'css', scss: 'scss', less: 'less',
    html: 'html', xml: 'xml', yaml: 'yaml', yml: 'yaml', toml: 'toml',
    py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java',
    c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cs: 'csharp', fs: 'fsharp',
    sh: 'shellscript', bash: 'shellscript', zsh: 'shellscript',
    sql: 'sql', r: 'r', swift: 'swift', kt: 'kotlin', php: 'php',
    lua: 'lua', dart: 'dart', vue: 'vue', svelte: 'svelte',
    csv: 'csv', parquet: 'parquet', ipynb: 'jupyter', qmd: 'quarto',
  };
  return map[ext] ?? 'plaintext';
}

// ─── Text models ──────────────────────────────────────────────────────────────

export type TextModelChangeKind = 'insert' | 'delete' | 'replace';

export interface TextModelChange {
  kind: TextModelChangeKind;
  /** 0-based line where the change starts. */
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  /** Text inserted (for insert/replace) or removed (for delete/replace). */
  text: string;
}

export interface TextModelSnapshot {
  version: number;
  lines: string[];
}

export interface LordModelEvents {
  onChange: TextModelChange[];
  onDispose: undefined;
}

/**
 * A mutable text document shared by any number of editors.
 * Line-oriented (0-based), with a monotonically increasing version used by
 * the buffer sync and diff engines.
 */
export class LordTextModel {
  public readonly uri: LordUri;
  public readonly languageId: string;
  /** Monotonic edit counter — bumped on every mutation. */
  public version = 0;
  private lines: string[];
  private readonly listeners = new Set<(changes: TextModelChange[]) => void>();

  constructor(uri: LordUri, initialContent: string, languageId?: string) {
    this.uri = uri;
    this.languageId = languageId ?? languageIdForFileName(uriBasename(uri));
    // Split without keeping a trailing empty line artifact
    this.lines = initialContent.length === 0 ? [''] : initialContent.split('\n');
  }

  public get lineCount(): number {
    return this.lines.length;
  }

  public get content(): string {
    return this.lines.join('\n');
  }

  /** 0-based line content, clamped. */
  public getLine(line: number): string {
    return this.lines[Math.max(0, Math.min(line, this.lines.length - 1))] ?? '';
  }

  public getLines(): string[] {
    return [...this.lines];
  }

  public snapshot(): TextModelSnapshot {
    return { version: this.version, lines: this.getLines() };
  }

  /** Replace a half-open line range [start, end) with the given lines. */
  public replaceLines(start: number, end: number, replacement: string[]): TextModelChange {
    const s = Math.max(0, Math.min(start, this.lines.length));
    const e = Math.max(s, Math.min(end, this.lines.length));
    const removed = this.lines.slice(s, e);
    this.lines.splice(s, e - s, ...replacement);
    this.version++;
    const change: TextModelChange = {
      kind: removed.length === 0 ? 'insert' : replacement.length === 0 ? 'delete' : 'replace',
      startLine: s,
      startColumn: 0,
      endLine: e,
      endColumn: 0,
      text: replacement.join('\n'),
    };
    this.emit(change);
    return change;
  }

  /** Replace the entire content in one change (Slow Apply path). */
  public setValue(content: string): TextModelChange {
    const newLines = content.length === 0 ? [''] : content.split('\n');
    return this.replaceLines(0, this.lines.length, newLines);
  }

  /** Apply a character-range edit at (line, column), both 0-based. */
  public applyEdit(
    startLine: number,
    startColumn: number,
    endLine: number,
    endColumn: number,
    text: string,
  ): TextModelChange {
    const sl = Math.max(0, Math.min(startLine, this.lines.length - 1));
    const el = Math.max(0, Math.min(endLine, this.lines.length - 1));
    const startText = this.lines[sl] ?? '';
    const endText = this.lines[el] ?? '';
    const sc = Math.max(0, Math.min(startColumn, startText.length));
    const ec = el === sl ? Math.max(sc, Math.min(endColumn, endText.length)) : Math.max(0, Math.min(endColumn, endText.length));

    const before = startText.slice(0, sc);
    const after = endText.slice(ec);
    const merged = (before + text + after).split('\n');
    return this.replaceLines(sl, el + 1, merged);
  }

  public onChange(listener: (changes: TextModelChange[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public dispose(): void {
    this.listeners.clear();
  }

  private emit(change: TextModelChange): void {
    for (const listener of this.listeners) listener([change]);
  }
}

export interface SharedModelInfo {
  uri: LordUri;
  model: LordTextModel;
  /** Number of live editors currently bound to this model. */
  refCount: number;
}

/**
 * One model service per runtime. Editors across surfaces share the same
 * `LordTextModel` for a given URI, so agent edits made in the sidebar are
 * instantly reflected in every open editor (Void's shared-model design).
 */
export class LordModelService {
  private readonly models = new Map<string, SharedModelInfo>();

  /** Get or create the shared model for a URI. Holds one reference. */
  public getOrCreate(uri: LordUri, initialContent = ''): LordTextModel {
    const key = uriKey(uri);
    const existing = this.models.get(key);
    if (existing) return existing.model;

    const model = new LordTextModel(uri, initialContent);
    // The model service itself holds one reference so an unreferenced model
    // survives until explicitly disposed via releaseRef.
    this.models.set(key, { uri, model, refCount: 1 });
    return model;
  }

  public get(uri: LordUri): LordTextModel | undefined {
    return this.models.get(uriKey(uri))?.model;
  }

  /** Reference management — editors call this when binding/unbinding. */
  public addRef(uri: LordUri): void {
    const key = uriKey(uri);
    if (!this.models.has(key)) this.getOrCreate(uri);
    const info = this.models.get(uriKey(uri));
    if (info) info.refCount++;
  }

  public releaseRef(uri: LordUri): void {
    const key = uriKey(uri);
    const info = this.models.get(key);
    if (!info) return;
    info.refCount--;
    if (info.refCount <= 0) {
      info.model.dispose();
      this.models.delete(key);
    }
  }

  public listModels(): SharedModelInfo[] {
    return [...this.models.values()];
  }

  public dispose(): void {
    for (const info of this.models.values()) info.model.dispose();
    this.models.clear();
  }
}
