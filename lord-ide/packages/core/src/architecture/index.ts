// LORD IDE — Architecture Enforcement (Phase 9.7)
// Automated checks that code follows the established layering and pattern
// rules, runnable locally and in CI. Policies are data (YAML/JSON), checks
// are pure functions over extracted facts, so violations are reproducible.
// ZCode architecture-check.mjs + architecture-policy.yaml inspired.

import { matchesGlob } from '../permission/index.js';

/** A source file reduced to the facts the rules need. */
export interface SourceFact {
  /** Repo-relative path using `/` separators, e.g. `packages/core/src/x.ts`. */
  path: string;
  /** Module specifiers of every import/export-from in the file. */
  imports: string[];
  /** Raw content — only needed by content rules. */
  content?: string;
}

export interface ArchitecturePolicy {
  id: string;
  description: string;
  /** Layer name → list of layer globs it may import. */
  layers: Record<string, string[]>;
  /** Import patterns that are forbidden anywhere (regex source). */
  forbiddenImports: Array<{ id: string; pattern: string; reason: string }>;
  /** Content rules applied per file (regex source, flags default 'gm'). */
  contentRules: Array<{
    id: string;
    pattern: string;
    flags?: string;
    reason: string;
    /** Only apply when the path matches this glob. */
    whenPath?: string;
  }>;
}

export interface ArchitectureViolation {
  file: string;
  ruleId: string;
  reason: string;
  /** The offending import for import rules. */
  detail?: string;
}

// ─── Fact extraction ─────────────────────────────────────────────────────────

/**
 * Extract module specifiers from TS/JS source: static imports,
 * re-exports, and dynamic `import('…')`. Type-only imports included —
 * a dependency is a dependency regardless of erasure.
 */
export function extractImports(source: string): string[] {
  const specifiers = new Set<string>();
  const patterns = [
    /\bfrom\s+['"]([^'"]+)['"]/g,
    /\bimport\s+['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bexport\s+\*\s+from\s+['"]([^'"]+)['"]/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) specifiers.add(m[1]!);
  }
  return Array.from(specifiers);
}

/** Build SourceFacts from path + content pairs (CI entry point). */
export function collectFacts(files: Array<{ path: string; content: string }>): SourceFact[] {
  return files.map((f) => ({ path: f.path, imports: extractImports(f.content), content: f.content }));
}

// ─── Layer resolution ────────────────────────────────────────────────────────

/** Which declared layer a file belongs to (first glob match; '' = unlayered). */
export function layerOf(path: string, policy: ArchitecturePolicy): string {
  for (const [layer, globs] of Object.entries(policy.layers)) {
    if (globs.some((g) => matchesGlob(g, path))) return layer;
  }
  return '';
}

/** Does an import specifier cross a forbidden layer boundary? */
export function importViolations(
  file: SourceFact,
  policy: ArchitecturePolicy,
  /** Resolver mapping an import specifier to a repo path (undefined = external). */
  resolve?: (specifier: string, fromPath: string) => string | undefined,
): ArchitectureViolation[] {
  const violations: ArchitectureViolation[] = [];
  const fromLayer = layerOf(file.path, policy);

  for (const specifier of file.imports) {
    // 1. Forbidden import patterns (package bans, deep dist imports, …)
    for (const rule of policy.forbiddenImports) {
      let re: RegExp;
      try {
        re = new RegExp(rule.pattern);
      } catch {
        continue; // bad policy regex must not break the check
      }
      if (re.test(specifier)) {
        violations.push({ file: file.path, ruleId: rule.id, reason: rule.reason, detail: specifier });
      }
    }

    // 2. Layer boundaries — only for specifiers that resolve inside the repo
    if (!resolve) continue;
    const target = resolve(specifier, file.path);
    if (!target || target === file.path) continue;
    const toLayer = layerOf(target, policy);
    if (!fromLayer || !toLayer || fromLayer === toLayer) continue;

    const allowed = policy.layers[fromLayer] ?? [];
    if (!allowed.some((g) => matchesGlob(g, target))) {
      violations.push({
        file: file.path,
        ruleId: `layer:${fromLayer}->${toLayer}`,
        reason: `Layer '${fromLayer}' must not import layer '${toLayer}'`,
        detail: specifier,
      });
    }
  }
  return violations;
}

// ─── Content rules ───────────────────────────────────────────────────────────

/** Apply regex content rules (banned patterns, forbidden APIs) to a file. */
export function contentViolations(
  file: SourceFact,
  policy: ArchitecturePolicy,
): ArchitectureViolation[] {
  if (file.content === undefined) return [];
  const violations: ArchitectureViolation[] = [];
  for (const rule of policy.contentRules) {
    if (rule.whenPath && !matchesGlob(rule.whenPath, file.path)) continue;
    let re: RegExp;
    try {
      re = new RegExp(rule.pattern, rule.flags ?? 'gm');
    } catch {
      continue;
    }
    const match = re.exec(file.content);
    if (match) {
      violations.push({
        file: file.path,
        ruleId: rule.id,
        reason: rule.reason,
        detail: match[0].slice(0, 120),
      });
    }
  }
  return violations;
}

// ─── Check runner ────────────────────────────────────────────────────────────

export interface ArchitectureReport {
  policyId: string;
  filesChecked: number;
  violations: ArchitectureViolation[];
  /** True when zero violations — CI exits non-zero otherwise. */
  pass: boolean;
}

/**
 * Run every architecture rule over a set of files.
 * `resolve` maps import specifiers to repo-relative paths for layer checks;
 * without it, only forbidden-import and content rules are evaluated.
 */
export function checkArchitecture(
  files: SourceFact[],
  policy: ArchitecturePolicy,
  resolve?: (specifier: string, fromPath: string) => string | undefined,
): ArchitectureReport {
  const violations: ArchitectureViolation[] = [];
  for (const file of files) {
    violations.push(...importViolations(file, policy, resolve));
    violations.push(...contentViolations(file, policy));
  }
  return {
    policyId: policy.id,
    filesChecked: files.length,
    violations,
    pass: violations.length === 0,
  };
}

/** Render a report as CI-friendly text (one violation per line). */
export function formatReport(report: ArchitectureReport): string {
  const lines = [
    `architecture-check [${report.policyId}]: ${report.filesChecked} files, ${report.violations.length} violation(s)`,
    ...report.violations.map(
      (v) => `  ${v.file}: [${v.ruleId}] ${v.reason}${v.detail ? ` — ${v.detail}` : ''}`,
    ),
  ];
  return lines.join('\n');
}

// ─── LORD's default policy ───────────────────────────────────────────────────

/**
 * The LORD IDE layering: `core` is the kernel (no outward deps), shared
 * packages build on it, apps compose packages. Mirrors package.json deps.
 */
export const LORD_ARCHITECTURE_POLICY: ArchitecturePolicy = {
  id: 'lord-default',
  description:
    'LORD IDE layering: core imports nothing internal; shared packages depend on core only; apps may compose packages.',
  layers: {
    core: ['packages/core/**'],
    'shared': ['packages/ui/**', 'packages/testing/**', 'packages/cli/**', 'packages/devops/**', 'packages/core/**'],
    'runtime': ['packages/agent-runtime/**', 'packages/mcp-hub/**', 'packages/extensions/**', 'packages/public-apis/**', 'packages/core/**'],
    'apps': ['apps/**', 'packages/**'],
  },
  forbiddenImports: [
    {
      id: 'no-relative-escape',
      pattern: '^(?:\\.\\.\\/){3,}',
      reason: 'Relative imports climbing 3+ levels escape the package — use workspace imports instead',
    },
    {
      id: 'no-core-deep-imports',
      pattern: '^@lord\\/core\\/(?:dist|src)\\/',
      reason: 'Import @lord/core from its package root, not dist/src internals',
    },
    {
      id: 'no-test-in-src',
      pattern: '^@lord\\/[^/]+\\/test',
      reason: 'Never import test code from production source',
    },
  ],
  contentRules: [
    {
      id: 'no-console-in-library',
      pattern: '\\bconsole\\.(log|debug)\\s*\\(',
      flags: 'gm',
      reason: 'Library code must use the event bus / logger, not console.log',
      whenPath: 'packages/*/src/**',
    },
    {
      id: 'no-any-cast',
      pattern: ':\\s*any\\b|as\\s+any\\b',
      flags: 'g',
      reason: "Avoid `any` — strict typing is a project rule (CONTRIBUTING: no 'any')",
      whenPath: 'packages/*/src/**',
    },
    {
      id: 'no-hardcoded-secrets',
      pattern: '(?:api[_-]?key|secret|token|password)\\s*[:=]\\s*[\'\"][A-Za-z0-9_\\-]{16,}[\'\"]',
      flags: 'gi',
      reason: 'Hardcoded credential detected — use environment variables',
    },
    {
      id: 'no-forbidden-browser-api-in-core',
      pattern: '\\b(?:window|document)\\.',
      flags: 'g',
      reason: 'packages/core must run in Node and the renderer — no DOM globals',
      whenPath: 'packages/core/src/**',
    },
  ],
};
