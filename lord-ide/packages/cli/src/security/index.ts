// LORD IDE — Bash Security Policy Engine (Phase 6.3)
// Granular command-execution policies for the terminal and the agents:
// catastrophic commands are always denied, mutating commands require user
// approval, and read-only mode allowlists safe reads only.
// ZCode bash-readonly-policy + claw-code permission system inspired.

import { parsePipeline } from '@lord/core';

export type PolicyDecision = 'allow' | 'deny' | 'ask';

export type SandboxMode = 'readonly' | 'standard' | 'unrestricted';

export interface SecurityPolicy {
  id: string;
  description: string;
  mode: SandboxMode;
  /** Extra regexes that force `allow` (checked before built-in ask rules). */
  allowPatterns?: string[];
  /** Extra regexes that force `deny` (checked before built-in ask rules). */
  denyPatterns?: string[];
}

interface PolicyRule {
  id: string;
  pattern: RegExp;
  reason: string;
}

/** Non-negotiable: these are denied in every mode, including unrestricted. */
const DENY_RULES: PolicyRule[] = [
  { id: 'rm-rf-root', pattern: /\brm\s+(?:-[a-z]+\s+)*-(?:rf|fr)\s+\/(?:\s|$)/, reason: 'Recursive delete of filesystem root' },
  { id: 'mkfs', pattern: /\bmkfs(?:\.\w+)?\b/, reason: 'Filesystem format' },
  { id: 'dd-device', pattern: /\bdd\b[^|]*\bof=\/dev\/(?:sd|nvme|hd)/, reason: 'Raw disk write via dd' },
  { id: 'fork-bomb', pattern: /:\(\)\s*\{[^}]*\}\s*;?\s*:/, reason: 'Fork bomb' },
  { id: 'pipe-to-shell', pattern: /\b(?:curl|wget)\b[^|]*\|\s*(?:sudo\s+)?(?:ba|z|fi)?sh\b/, reason: 'Remote script piped into a shell' },
  { id: 'chmod-777-root', pattern: /\bchmod\s+(?:-R\s+)?777\s+\/(?:\s|$)/, reason: 'World-writable filesystem root' },
  { id: 'shutdown', pattern: /\b(?:shutdown|reboot|halt|poweroff)\b/, reason: 'System power control' },
  { id: 'history-wipe', pattern: /\bhistory\s+-c\b/, reason: 'Shell history wipe' },
  { id: 'device-write', pattern: />\s*\/dev\/(?:sd|nvme|hd)/, reason: 'Direct write to a block device' },
];

/** Mutating operations that require explicit user approval in standard mode. */
const ASK_RULES: PolicyRule[] = [
  { id: 'git-push', pattern: /\bgit\s+push\b/, reason: 'Pushes commits to the remote' },
  { id: 'git-destructive', pattern: /\bgit\s+(?:push\s+\S+\s+--force|push\s+--force|reset\s+--hard|clean\s+-[a-z]*f|filter-branch|filter-repo)\b/, reason: 'Destructive git operation' },
  { id: 'package-publish', pattern: /\b(?:npm|pnpm|yarn)\s+publish\b/, reason: 'Publishes a package' },
  { id: 'docker-push', pattern: /\bdocker\s+push\b/, reason: 'Pushes an image to a registry' },
  { id: 'docker-prune', pattern: /\bdocker\s+(?:system\s+prune|volume\s+rm|container\s+prune)\b/, reason: 'Removes docker resources' },
  { id: 'kubectl-mutate', pattern: /\bkubectl\s+(?:apply|delete|patch|scale|rollout\s+undo|cordon|drain)\b/, reason: 'Mutates the cluster' },
  { id: 'cloud-mutate', pattern: /\b(?:aws|gcloud|az)\b.*\b(?:delete|terminate|destroy|revoke)\b/, reason: 'Mutates cloud resources' },
  { id: 'db-write', pattern: /\b(?:DROP|TRUNCATE|DELETE\s+FROM|ALTER\s+TABLE|UPDATE\s+\w+\s+SET)\b/i, reason: 'Writes to a database' },
  { id: 'sudo', pattern: /\bsudo\b/, reason: 'Escalates privileges' },
  { id: 'rm', pattern: /\brm\b/, reason: 'Deletes files' },
  { id: 'file-redirect', pattern: /(^|[\s;|(])>\s*\S/, reason: 'Writes/overwrites a file' },
  { id: 'install', pattern: /\b(?:npm|pnpm|yarn|pip3?|apt(?:-get)?|brew|choco|winget|cargo)\s+(?:install|add|i)\b/, reason: 'Installs packages' },
  { id: 'process-kill', pattern: /\b(?:kill|pkill|killall)\b/, reason: 'Kills processes' },
  { id: 'env-export', pattern: /\bexport\s+\w+=/, reason: 'Modifies shell environment' },
];

/** Read-only safe commands: allowed in readonly mode (per pipeline segment). */
const READONLY_PATTERNS: RegExp[] = [
  /^\s*(?:ls|cat|head|tail|grep|rg|find|which|echo|pwd|whoami|hostname|env|printenv|date|wc|sort|uniq|cut|awk|sed\s+-n|diff|stat|file|tree|du|df|ps|top\s+-b|uname|arch|groups|id)\b/,
  /^\s*git\s+(?:status|log|diff|show|branch|remote|tag|stash\s+list|rev-parse|blame|describe|ls-files|config\s+--get)\b/,
  /^\s*(?:node|npm|pnpm|yarn|python3?|go|cargo|rustc|java|dotnet|tsc|gcc|make|docker|kubectl|terraform)\s+(?:-v|--version|version)\b/,
  /^\s*(?:tsc|eslint|prettier|vitest|pytest)\b/,
  /^\s*docker\s+(?:ps|images|logs|inspect|version|compose\s+ps)\b/,
  /^\s*kubectl\s+(?:get|describe|logs|top|config\s+view|version)\b/,
  /^\s*(?:npm|pnpm|yarn)\s+(?:run\s+)?(?:lint|typecheck|build|test|test:unit)\b/,
  /^\s*pnpm\s+(?:-v|--version|list|why|outdated|audit)\b/,
  /^\s*man\s+\S+\b/,
  /^\s*ssh\s+.*\b(?:-v|--version)\b/,
];

export interface PolicyVerdict {
  decision: PolicyDecision;
  /** Matching rule id (`custom-*` for user patterns). */
  ruleId: string;
  reason: string;
}

export class PolicyViolationError extends Error {
  constructor(
    public readonly verdict: PolicyVerdict,
    public readonly command: string,
  ) {
    super(`Blocked by policy '${verdict.ruleId}': ${verdict.reason}`);
    this.name = 'PolicyViolationError';
  }
}

export const READONLY_POLICY: SecurityPolicy = {
  id: 'bash-readonly',
  description: 'Only read-only commands execute; everything else is denied.',
  mode: 'readonly',
};

export const STANDARD_POLICY: SecurityPolicy = {
  id: 'bash-standard',
  description: 'Safe commands run freely; mutating commands ask for approval; catastrophic commands are denied.',
  mode: 'standard',
};

function matchesAny(command: string, patterns: string[]): PolicyRule | null {
  for (const raw of patterns) {
    try {
      if (new RegExp(raw).test(command)) {
        return { id: `custom:${raw}`, pattern: new RegExp(raw), reason: 'User policy pattern' };
      }
    } catch {
      // invalid user regex — skip it rather than break the shell
    }
  }
  return null;
}

function firstDeny(segment: string): PolicyRule | null {
  for (const rule of DENY_RULES) {
    if (rule.pattern.test(segment)) return rule;
  }
  return null;
}

function firstAsk(segment: string): PolicyRule | null {
  for (const rule of ASK_RULES) {
    if (rule.pattern.test(segment)) return rule;
  }
  return null;
}

function readonlySafe(segment: string): boolean {
  return READONLY_PATTERNS.some((pattern) => pattern.test(segment));
}

/**
 * Evaluate a command line (which may contain pipelines and chains) against a
 * policy. Every pipeline segment must pass: `curl x | sh` is judged by its
 * parts, not its whole.
 */
export function evaluateCommand(command: string, policy: SecurityPolicy = STANDARD_POLICY): PolicyVerdict {
  const segments = parsePipeline(command);
  const judged = segments.length > 0 ? segments : [command.trim()];

  // 1. Catastrophic rules also match the whole line — multi-segment patterns
  //    like `curl … | sh` never match once the pipeline is split.
  const fullDeny = firstDeny(command);
  if (fullDeny) return { decision: 'deny', ruleId: fullDeny.id, reason: fullDeny.reason };

  for (const segment of judged) {
    // 1. Catastrophic commands are denied in every mode.
    const deny = firstDeny(segment);
    if (deny) return { decision: 'deny', ruleId: deny.id, reason: deny.reason };

    // 2. User deny patterns.
    const customDeny = policy.denyPatterns ? matchesAny(segment, policy.denyPatterns) : null;
    if (customDeny) return { decision: 'deny', ruleId: customDeny.id, reason: 'Denied by user policy pattern' };

    // 3. Readonly mode: everything not explicitly read-only is denied.
    if (policy.mode === 'readonly' && !readonlySafe(segment)) {
      return {
        decision: 'deny',
        ruleId: 'readonly-mode',
        reason: `Read-only mode: '${segment}' is not a recognized read-only command`,
      };
    }

    // 4. User allow patterns bypass approval.
    const customAllow = policy.allowPatterns ? matchesAny(segment, policy.allowPatterns) : null;
    if (customAllow) continue;

    // 5. Approval rules (standard mode only).
    if (policy.mode === 'standard') {
      const ask = firstAsk(segment);
      if (ask) return { decision: 'ask', ruleId: ask.id, reason: ask.reason };
    }
  }

  return { decision: 'allow', ruleId: 'default', reason: 'No policy rule matched' };
}

/** Throw a PolicyViolationError unless the command is allowed. */
export function assertCommandAllowed(command: string, policy: SecurityPolicy = STANDARD_POLICY): PolicyVerdict {
  const verdict = evaluateCommand(command, policy);
  if (verdict.decision === 'deny') throw new PolicyViolationError(verdict, command);
  return verdict;
}

/** Human-readable policy summary for the approval prompt / settings UI. */
export function describePolicy(policy: SecurityPolicy): string {
  const counts = { deny: DENY_RULES.length, ask: ASK_RULES.length };
  const custom = (policy.denyPatterns?.length ?? 0) + (policy.allowPatterns?.length ?? 0);
  return `${policy.id} [${policy.mode}] — ${policy.description} (${counts.deny} deny rules, ${counts.ask} approval rules${custom ? `, ${custom} custom patterns` : ''})`;
}
