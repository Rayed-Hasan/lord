// LORD IDE — Symbol Outline Sidebar (Phase 1.8)
// Geany/Zed-inspired fast symbol extraction and navigation model.

export type SymbolKind = 'class' | 'interface' | 'function' | 'method' | 'type' | 'enum' | 'const';

export interface OutlineSymbol {
  name: string;
  kind: SymbolKind;
  line: number;
  column: number;
  container?: string;
}

const TS_PATTERNS: Array<{ kind: SymbolKind; regex: RegExp }> = [
  { kind: 'class', regex: /^(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'interface', regex: /^(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'type', regex: /^(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*=/ },
  { kind: 'enum', regex: /^(?:export\s+)?enum\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'function', regex: /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'const', regex: /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/ },
];

const PY_PATTERNS: Array<{ kind: SymbolKind; regex: RegExp }> = [
  { kind: 'class', regex: /^class\s+([A-Za-z_][\w]*)/ },
  { kind: 'function', regex: /^(?:async\s+)?def\s+([A-Za-z_][\w]*)/ },
];

const RUST_PATTERNS: Array<{ kind: SymbolKind; regex: RegExp }> = [
  { kind: 'class', regex: /^(?:pub\s+)?struct\s+([A-Za-z_][\w]*)/ },
  { kind: 'enum', regex: /^(?:pub\s+)?enum\s+([A-Za-z_][\w]*)/ },
  { kind: 'interface', regex: /^(?:pub\s+)?trait\s+([A-Za-z_][\w]*)/ },
  { kind: 'function', regex: /^(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_][\w]*)/ },
];

/** Extract top-level and class symbols with 1-based line numbers for instant outline navigation. */
export function extractOutlineSymbols(
  source: string,
  language: 'ts' | 'js' | 'python' | 'rust' = 'ts',
): OutlineSymbol[] {
  const patterns =
    language === 'python' ? PY_PATTERNS : language === 'rust' ? RUST_PATTERNS : TS_PATTERNS;
  const symbols: OutlineSymbol[] = [];
  const lines = source.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;
    for (const { kind, regex } of patterns) {
      const m = regex.exec(trimmed);
      if (m?.[1]) {
        symbols.push({
          name: m[1],
          kind,
          line: i + 1,
          column: raw.indexOf(trimmed) + 1,
        });
        break;
      }
    }
  }
  return symbols;
}

/** Filter outline symbols by case-insensitive substring query. */
export function filterOutlineSymbols(symbols: OutlineSymbol[], query: string): OutlineSymbol[] {
  const q = query.trim().toLowerCase();
  if (!q) return symbols;
  return symbols.filter((s) => s.name.toLowerCase().includes(q) || s.kind.includes(q));
}
