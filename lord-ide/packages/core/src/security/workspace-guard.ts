// LORD IDE — Workspace & Command Execution Security Guard (@lord/core)
// Prevents prefix-bypass attacks (/repo-evil vs /repo), symlink escapes,
// arbitrary root injection, and dangerous shell commands.

import { existsSync, realpathSync } from 'fs';
import { dirname, isAbsolute, parse, relative, resolve, sep } from 'path';

const BLOCKED_ROOT_PATTERNS = [
  /^[/\\]$/,
  /^[A-Za-z]:[/\\]?$/,
  /[/\\]Windows([/\\]System32)?$/i,
  /^\/(etc|proc|sys|dev|boot|root|sbin|usr[/\\]sbin)([/\\]|$)/,
  /[/\\]\.(ssh|aws|gnupg|kube)([/\\]|$)/i,
];

function normalizeForPlatform(p: string): string {
  return process.platform === 'win32' ? p.toLowerCase() : p;
}

function realpathOrAncestor(targetPath: string): string {
  const abs = resolve(targetPath);
  if (existsSync(abs)) {
    return realpathSync(abs);
  }
  const parent = dirname(abs);
  if (parent === abs) return abs;
  const base = abs.slice(parent.length).replace(/^[/\\]+/, '');
  return resolve(realpathOrAncestor(parent), base);
}

/**
 * Strict path-containment check using `realpathSync` + `path.relative`.
 * Rejects prefix tricks (e.g. `/repo-evil` when root is `/repo`), `..` traversal,
 * and symlink escapes.
 */
export function resolvePathInsideRoot(rootDir: string, targetRelOrAbs: string): string {
  const realRoot = realpathOrAncestor(rootDir);
  const candidate = resolve(realRoot, targetRelOrAbs);
  const realCandidate = realpathOrAncestor(candidate);

  const normRoot = normalizeForPlatform(realRoot);
  const normCandidate = normalizeForPlatform(realCandidate);

  const rel = relative(normRoot, normCandidate);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`Access denied: path escapes workspace root (${targetRelOrAbs})`);
  }
  return realCandidate;
}

/**
 * Validate a caller-supplied workspace root against:
 *  1. System/credential blocklist (no `/`, `C:\`, `/etc`, `C:\Windows`, `.ssh`, `.aws`)
 *  2. Explicit allowlist (`defaultRoot`, `LORD_ALLOWED_ROOTS` env var, or `extraAllowedRoots`)
 */
export function validateWorkspaceRoot(
  requestedRoot: string | null | undefined,
  defaultRoot: string,
  extraAllowedRoots: string[] = [],
): string {
  const raw = requestedRoot?.trim();
  const target = raw ? resolve(raw) : resolve(defaultRoot);

  const parsed = parse(target);
  if (target === parsed.root) {
    throw new Error('Refusing to open filesystem root as workspace');
  }
  for (const pattern of BLOCKED_ROOT_PATTERNS) {
    if (pattern.test(target)) {
      throw new Error(`Refusing to open protected directory as workspace: ${target}`);
    }
  }

  const envAllowed = (process.env['LORD_ALLOWED_ROOTS'] ?? '')
    .split(process.platform === 'win32' ? ';' : ':')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowed = [defaultRoot, ...extraAllowedRoots, ...envAllowed].map((r) =>
    normalizeForPlatform(realpathOrAncestor(r)),
  );
  const normTarget = normalizeForPlatform(realpathOrAncestor(target));

  const isAllowed = allowed.some((root) => {
    const rel = relative(root, normTarget);
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
  });

  if (!isAllowed) {
    throw new Error(`Workspace root is not authorized: ${target}`);
  }

  return realpathOrAncestor(target);
}

const DANGEROUS_COMMAND_PATTERNS: RegExp[] = [
  /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+[/\\](\s|$)/i,
  /\b(mkfs|fdisk|diskpart|format\s+[a-z]:)\b/i,
  /\bdd\s+if=.*\bof=\/dev\//i,
  /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  /\b(shutdown|reboot|halt|poweroff)\b/i,
  /\b(iex|Invoke-Expression)\s*\(\s*(irm|Invoke-RestMethod|iwr|Invoke-WebRequest)/i,
  /\bcurl\b[^|]*\|\s*(sh|bash|zsh|pwsh|powershell)\b/i,
];

/** Reject obviously destructive shell commands before execution. */
export function validateTerminalCommand(command: string): void {
  const trimmed = command.trim();
  if (!trimmed) throw new Error('Empty command');
  if (trimmed.length > 8192) throw new Error('Command exceeds maximum length (8192 chars)');
  for (const pattern of DANGEROUS_COMMAND_PATTERNS) {
    if (pattern.test(trimmed)) {
      throw new Error('Blocked potentially destructive shell command');
    }
  }
}
