// LORD IDE — Permission System (Phase 9.4)
// Zero-trust gate for agent actions: file writes, network access, command
// execution, and MCP tool calls require explicit user approval unless a rule
// pre-authorizes them. Decisions can be remembered per-session or persisted.
// ZCode core/src/permission + claw-code permission system inspired.

import { generateId } from '../utils/index.js';

export type PermissionKind =
  | 'file-write'
  | 'file-delete'
  | 'network'
  | 'command'
  | 'mcp-tool'
  | 'agent-autonomy';

export type PermissionDecision = 'allow' | 'ask' | 'deny';

/** A request produced when an agent wants to perform a gated action. */
export interface PermissionRequest {
  id: string;
  kind: PermissionKind;
  /** What the agent wants to do, human-readable (target path, URL, command). */
  target: string;
  /** Why — agent's stated rationale, shown in the approval prompt. */
  reason?: string;
  /** Agent/session that initiated it. */
  actor: string;
  createdAt: number;
}

export interface PermissionVerdict {
  request: PermissionRequest;
  decision: PermissionDecision;
  /** Rule that decided it ('default' when prompted the user). */
  ruleId: string;
  /** True when the user chose "remember this decision". */
  remembered: boolean;
}

export interface PermissionRule {
  id: string;
  kind: PermissionKind;
  /** Glob-style pattern matched against the target (`*` and `**`). */
  pattern: string;
  decision: Exclude<PermissionDecision, 'ask'>;
  /** 'session' rules vanish on restart; 'persistent' survive via store. */
  scope: 'session' | 'persistent';
  /** Optional actor restriction (e.g. only the test agent may run commands). */
  actor?: string;
}

/** Approval prompt handler — resolves what the user clicked. */
export type ApprovalHandler = (
  request: PermissionRequest,
) => Promise<{ decision: 'allow' | 'deny'; remember: boolean }>;

// ─── Pattern matching ────────────────────────────────────────────────────────

/**
 * Glob match supporting `*` (any run of chars except `/`), `**` (any run
 * including `/`), `?` (single char) and `{a,b}` brace alternation.
 * Everything else is literal.
 */
export function matchesGlob(pattern: string, value: string): boolean {
  return expandBraces(pattern).some((alt) => matchesSimpleGlob(alt, value));
}

/** Expand one level of `{a,b}` alternation into concrete patterns. */
function expandBraces(pattern: string): string[] {
  const open = pattern.indexOf('{');
  if (open < 0) return [pattern];
  let depth = 0;
  let close = -1;
  for (let i = open; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) { close = i; break; }
    }
  }
  if (close < 0) return [pattern]; // unbalanced — treat literally
  const prefix = pattern.slice(0, open);
  const suffix = pattern.slice(close + 1);
  const inner = pattern.slice(open + 1, close);
  const results: string[] = [];
  for (const alt of splitTopLevel(inner)) {
    for (const expanded of expandBraces(prefix + alt + suffix)) {
      if (!results.includes(expanded)) results.push(expanded);
    }
  }
  return results;
}

/** Split on commas that are not nested inside braces. */
function splitTopLevel(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of inner) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

function matchesSimpleGlob(pattern: string, value: string): boolean {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const source = escaped
    .replace(/\*\*\//g, '\u0001') // `**/` matches zero or more directories
    .replace(/\*\*/g, '\u0000')
    .replace(/\?/g, '\u0002') // placeholder before we inject real `?`s
    .replace(/\*/g, '[^/]*')
    .replace(/\u0001/g, '(?:.*/)?')
    .replace(/\u0000/g, '.*')
    .replace(/\u0002/g, '[^/]');
  return new RegExp(`^${source}$`).test(value);
}

/** Default zero-trust rules: safe reads allowed, everything else asks. */
export const DEFAULT_PERMISSION_RULES: PermissionRule[] = [
  {
    id: 'allow-workspace-reads',
    kind: 'file-write',
    pattern: '**/.lord/allowlist',
    decision: 'allow',
    scope: 'session',
  },
  {
    id: 'deny-secrets',
    kind: 'file-write',
    pattern: '**/{.env,.env.*,*.pem,id_rsa,id_ed25519,credentials}',
    decision: 'deny',
    scope: 'session',
  },
  {
    id: 'deny-secret-network',
    kind: 'network',
    pattern: '**/{*.internal,metadata.google.internal,169.254.169.254}',
    decision: 'deny',
    scope: 'session',
  },
];

// ─── Permission manager ──────────────────────────────────────────────────────────

/** Optional persistence for `persistent`-scope rules (e.g. config.json). */
export interface PermissionStore {
  load(): PermissionRule[] | Promise<PermissionRule[]>;
  save(rules: PermissionRule[]): void | Promise<void>;
}

export interface PermissionManagerOptions {
  /** Injected approval prompt. Without it, `ask` resolves to `deny`. */
  approve?: ApprovalHandler;
  /** Persistence for persistent-scope rules. */
  store?: PermissionStore;
  /** Seed rules (defaults to DEFAULT_PERMISSION_RULES). */
  rules?: PermissionRule[];
  now?: () => number;
}

/**
 * The zero-trust permission gate. Evaluation order:
 * 1. Deny rules (built-in + user) — always win.
 * 2. Allow rules (user before built-in).
 * 3. Default: `ask` — prompt the user (or deny when no prompt is wired).
 */
export class PermissionManager {
  private rules: PermissionRule[];
  private readonly approve: ApprovalHandler | undefined;
  private readonly store: PermissionStore | undefined;
  private readonly now: () => number;
  private readonly promptLog: PermissionRequest[] = [];
  /** Listeners notified on every resolved verdict (audit trail / telemetry). */
  private readonly listeners = new Set<(v: PermissionVerdict) => void>();

  constructor(options: PermissionManagerOptions = {}) {
    this.rules = [...(options.rules ?? DEFAULT_PERMISSION_RULES)];
    this.approve = options.approve;
    this.store = options.store;
    this.now = options.now ?? Date.now;
  }

  /** Load persisted rules (call once at startup). */
  public async init(): Promise<void> {
    if (!this.store) return;
    const persisted = await this.store.load();
    for (const rule of persisted) {
      if (!this.rules.some((r) => r.id === rule.id)) this.rules.push(rule);
    }
  }

  public listRules(): PermissionRule[] {
    return [...this.rules];
  }

  public addRule(rule: PermissionRule): void {
    this.rules = this.rules.filter((r) => r.id !== rule.id).concat(rule);
    void this.store?.save(this.rules.filter((r) => r.scope === 'persistent'));
  }

  public removeRule(id: string): void {
    this.rules = this.rules.filter((r) => r.id !== id);
    void this.store?.save(this.rules.filter((r) => r.scope === 'persistent'));
  }

  public onVerdict(listener: (v: PermissionVerdict) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Requests the user was actually prompted for (approval UI history). */
  public promptHistory(): PermissionRequest[] {
    return [...this.promptLog];
  }

  /**
   * Create and resolve a permission request.
   * Never throws: a denied request is a verdict, not an error.
   */
  public async request(input: {
    kind: PermissionKind;
    target: string;
    actor: string;
    reason?: string;
  }): Promise<PermissionVerdict> {
    const request: PermissionRequest = {
      id: generateId(),
      kind: input.kind,
      target: input.target,
      actor: input.actor,
      createdAt: this.now(),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
    };

    const matched = this.matchRule(request);
    let decision: PermissionDecision;
    let ruleId: string;
    let remembered = false;

    if (matched) {
      decision = matched.decision;
      ruleId = matched.id;
    } else if (this.approve) {
      this.promptLog.push(request);
      const answer = await this.approve(request);
      decision = answer.decision;
      ruleId = `user:${answer.decision}`;
      remembered = answer.remember;
      if (answer.remember) {
        this.addRule({
          id: `remembered:${request.kind}:${request.target}`,
          kind: request.kind,
          pattern: request.target,
          decision: answer.decision === 'allow' ? 'allow' : 'deny',
          scope: 'session',
          actor: request.actor,
        });
      }
    } else {
      // No prompt wired (headless/CI): fail closed, per zero-trust.
      decision = 'deny';
      ruleId = 'no-prompt';
    }

    const verdict: PermissionVerdict = { request, decision, ruleId, remembered };
    for (const listener of this.listeners) listener(verdict);
    return verdict;
  }

  /** Convenience: resolve to a boolean (deny/ask-without-prompt → false). */
  public async allowed(input: {
    kind: PermissionKind;
    target: string;
    actor: string;
    reason?: string;
  }): Promise<boolean> {
    const verdict = await this.request(input);
    return verdict.decision === 'allow';
  }

  /** First rule matching kind + target (deny rules evaluated first). */
  private matchRule(request: PermissionRequest): PermissionRule | undefined {
    const candidates = this.rules.filter(
      (r) =>
        r.kind === request.kind &&
        (!r.actor || r.actor === request.actor) &&
        matchesGlob(r.pattern, request.target),
    );
    return candidates.find((r) => r.decision === 'deny') ?? candidates.find((r) => r.decision === 'allow');
  }
}
