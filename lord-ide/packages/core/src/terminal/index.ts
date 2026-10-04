// LORD IDE — Integrated Terminal v2 (Phase 6.1)
// Shell intelligence layer behind the IDE terminal: a frecency-ranked command
// history with prefix/fuzzy search, built-in command suggestions with
// descriptions, and a quote-aware tokenizer / pipeline splitter used by the
// suggestion engine and the security policy engine (Phase 6.3).
// Inspired by ZCode's TUI command palette and Geany's built-in terminal.

export interface TerminalHistoryEntry {
  command: string;
  cwd: string;
  at: number;
  exitCode?: number;
  durationMs?: number;
}

export interface CommandSuggestion {
  command: string;
  description?: string;
  source: 'history' | 'builtin';
  /** Higher is better. */
  score: number;
}

/** Common developer commands offered before any history exists. */
export const BUILTIN_COMMANDS: Array<{ command: string; description: string }> = [
  { command: 'git status', description: 'Show working tree status' },
  { command: 'git log --oneline -20', description: 'Recent commits, one line each' },
  { command: 'git diff', description: 'Show unstaged changes' },
  { command: 'git diff --staged', description: 'Show staged changes' },
  { command: 'git add -A', description: 'Stage all changes' },
  { command: 'git commit -m ""', description: 'Commit staged changes' },
  { command: 'git pull --rebase', description: 'Pull with rebase' },
  { command: 'git push', description: 'Push current branch' },
  { command: 'git branch --show-current', description: 'Print current branch name' },
  { command: 'git stash', description: 'Stash working changes' },
  { command: 'pnpm install', description: 'Install workspace dependencies' },
  { command: 'pnpm run build', description: 'Build the project' },
  { command: 'pnpm test', description: 'Run the test suite' },
  { command: 'pnpm typecheck', description: 'Type-check without emitting' },
  { command: 'npm install', description: 'Install dependencies' },
  { command: 'npm run dev', description: 'Start the dev server' },
  { command: 'node --version', description: 'Print Node.js version' },
  { command: 'docker ps', description: 'List running containers' },
  { command: 'docker compose up -d', description: 'Start services in background' },
  { command: 'docker compose logs -f', description: 'Follow service logs' },
  { command: 'docker build -t app .', description: 'Build an image from the Dockerfile' },
  { command: 'kubectl get pods', description: 'List pods in the current namespace' },
  { command: 'kubectl describe pod', description: 'Inspect a pod' },
  { command: 'kubectl logs -f', description: 'Follow pod logs' },
  { command: 'ls -la', description: 'List directory contents' },
  { command: 'grep -rn "TODO" .', description: 'Search for TODO markers' },
  { command: 'rg "pattern"', description: 'Fast recursive search' },
  { command: 'curl -s http://localhost:3000/health', description: 'Check a health endpoint' },
  { command: 'ssh user@host', description: 'Open an SSH session' },
  { command: 'cargo build --release', description: 'Build Rust in release mode' },
  { command: 'cargo test', description: 'Run Rust tests' },
  { command: 'go build ./...', description: 'Build all Go packages' },
  { command: 'python -m pytest', description: 'Run Python tests' },
];

/**
 * Shell history with frecency ranking. Commands are deduplicated for
 * suggestions but the raw log keeps every execution for auditing.
 */
export class CommandHistory {
  private readonly log: TerminalHistoryEntry[] = [];
  private readonly frequency = new Map<string, number>();
  private readonly lastUsed = new Map<string, number>();

  constructor(private readonly cap = 1000) {}

  public add(command: string, cwd: string, result?: { exitCode?: number; durationMs?: number }): void {
    const trimmed = command.trim();
    if (!trimmed) return;
    const entry: TerminalHistoryEntry = {
      command: trimmed,
      cwd,
      at: Date.now(),
      ...(result?.exitCode !== undefined ? { exitCode: result.exitCode } : {}),
      ...(result?.durationMs !== undefined ? { durationMs: result.durationMs } : {}),
    };
    this.log.push(entry);
    if (this.log.length > this.cap) this.log.shift();
    this.frequency.set(trimmed, (this.frequency.get(trimmed) ?? 0) + 1);
    this.lastUsed.set(trimmed, entry.at);
  }

  public get size(): number {
    return this.log.length;
  }

  public recent(n: number): TerminalHistoryEntry[] {
    return this.log.slice(-n).reverse();
  }

  /** Number of times a command was executed. */
  public freq(command: string): number {
    return this.frequency.get(command) ?? 0;
  }

  /**
   * Frecency-ranked search: prefix matches beat substring matches; within a
   * tier, frequency and recency decide. Returns distinct commands.
   */
  public search(query: string, limit = 10): TerminalHistoryEntry[] {
    const q = query.trim().toLowerCase();
    if (!q) return this.recent(limit);
    const now = Date.now();
    const scored = new Map<string, { entry: TerminalHistoryEntry; score: number }>();

    for (const entry of this.log) {
      const cmd = entry.command.toLowerCase();
      const isPrefix = cmd.startsWith(q);
      const isSubstring = cmd.includes(q);
      if (!isPrefix && !isSubstring) continue;
      const freq = this.frequency.get(entry.command) ?? 1;
      const ageMinutes = (now - entry.at) / 60000;
      const recency = 1 / (1 + ageMinutes / 60); // half-life ≈ 1h
      const score = (isPrefix ? 100 : 40) + Math.min(50, freq * 5) + recency * 10;
      const previous = scored.get(entry.command);
      if (!previous || score > previous.score) {
        scored.set(entry.command, { entry, score });
      }
    }

    return [...scored.values()]
      .sort((a, b) => b.score - a.score || b.entry.at - a.entry.at)
      .slice(0, limit)
      .map((s) => s.entry);
  }
}

/**
 * Suggest commands for the current input. History wins over built-ins for the
 * same command string; results are ranked by match quality.
 */
export function suggestCommands(
  input: string,
  history: CommandHistory,
  options: { limit?: number } = {},
): CommandSuggestion[] {
  const limit = options.limit ?? 8;
  const q = input.trim().toLowerCase();
  const results = new Map<string, CommandSuggestion>();

  const historyMatches = history.search(q, limit * 2);
  historyMatches.forEach((entry, index) => {
    results.set(entry.command, {
      command: entry.command,
      source: 'history',
      score: 1000 - index,
    });
  });

  for (const builtin of BUILTIN_COMMANDS) {
    const cmd = builtin.command.toLowerCase();
    if (q && !cmd.startsWith(q) && !cmd.includes(q)) continue;
    if (results.has(builtin.command)) continue;
    const prefixBonus = q && cmd.startsWith(q) ? 100 : 0;
    results.set(builtin.command, {
      command: builtin.command,
      description: builtin.description,
      source: 'builtin',
      score: prefixBonus + 10,
    });
  }

  return [...results.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Split a command line into tokens, respecting single/double quotes and escapes. */
export function tokenize(line: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;
  let hasToken = false;

  for (const ch of line) {
    if (escaped) {
      current += ch;
      escaped = false;
      hasToken = true;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (ch === ' ' || ch === '\t') {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
      continue;
    }
    current += ch;
    hasToken = true;
  }
  if (hasToken) tokens.push(current);
  return tokens;
}

/** Split a command line into pipeline segments on unquoted `|`, `;`, `&`, `&&`, `||`. */
export function parsePipeline(line: string): string[] {
  const segments: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      current += ch;
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    // Two-char operators (&&, ||) count as a single separator.
    if ((ch === '&' || ch === '|') && line[i + 1] === ch) {
      const trimmed = current.trim();
      if (trimmed) segments.push(trimmed);
      current = '';
      i++;
      continue;
    }
    if (ch === '|' || ch === ';' || ch === '&') {
      const trimmed = current.trim();
      if (trimmed) segments.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }
  const trimmed = current.trim();
  if (trimmed) segments.push(trimmed);
  return segments;
}
