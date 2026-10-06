// LORD IDE — Agent Skills Engine
// Skills are reusable AI-powered macros that developers can invoke by name

import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import type { AgentSkill } from '@lord/core';
import { safeJsonParse } from '@lord/core';

/** Built-in LORD skills (loaded from packages/extensions/skills/) */
export const BUILTIN_SKILLS: AgentSkill[] = [
  {
    id: 'build',
    name: 'Build & Fix',
    description: 'Compile the project and automatically fix any build errors.',
    prompt: `Run the project build command. If there are errors, analyze each error carefully and fix them one by one. Show the fix for each error with a brief explanation. After all fixes, confirm the build would succeed.`,
    tags: ['build', 'compile', 'errors'],
    version: '1.0.0',
  },
  {
    id: 'review',
    name: 'Code Review',
    description: 'Perform a thorough code review with structured findings.',
    prompt: `Perform a thorough code review of the provided code or files. Structure your review as:

## Summary
Brief overall assessment.

## Issues
- 🔴 **Critical**: Security vulnerabilities, data loss risks, crashes
- 🟠 **Major**: Logic errors, performance problems, architectural issues
- 🟡 **Minor**: Style inconsistencies, missing edge cases, dead code
- 🔵 **Suggestion**: Improvements, better patterns, nice-to-haves

## Verdict
Overall quality score (1-10) and whether it's ready to merge.`,
    tags: ['review', 'quality', 'security'],
    version: '1.0.0',
  },
  {
    id: 'ship',
    name: 'Ship',
    description: 'Commit, test, and create a PR — end-to-end in one shot.',
    prompt: `Help the developer ship their current changes:
1. Analyze the git diff and summarize what changed
2. Generate a conventional commit message (feat/fix/refactor/etc.)
3. Identify which tests should be run for these changes
4. Draft a clear, concise PR description with: Summary, Changes, Testing, Screenshots (if UI)
5. Flag any concerns before shipping`,
    tags: ['git', 'commit', 'pr', 'ship'],
    version: '1.0.0',
  },
  {
    id: 'spec',
    name: 'Write Spec',
    description: 'Generate a detailed technical spec from a feature description.',
    prompt: `Generate a detailed technical specification for the described feature. Include:

## Overview
What this feature does and why it's needed.

## Requirements
Functional and non-functional requirements as a checklist.

## Technical Design
- Data models / schema changes
- API endpoints or function signatures
- Architecture decisions and trade-offs

## Implementation Plan
Ordered list of implementation tasks, each small enough to complete in one session.

## Open Questions
Things that need decisions before or during implementation.`,
    tags: ['spec', 'planning', 'requirements'],
    version: '1.0.0',
  },
  {
    id: 'simplify',
    name: 'Simplify',
    description: 'Reduce code complexity without changing behavior.',
    prompt: `Analyze the provided code and simplify it. Goals:
- Reduce cyclomatic complexity
- Remove duplication (DRY principle)
- Replace verbose patterns with idiomatic alternatives
- Improve naming for clarity
- Reduce nesting depth

Show the simplified version with a brief explanation of each change. Ensure all behavior is preserved.`,
    tags: ['refactor', 'complexity', 'clean'],
    version: '1.0.0',
  },
  {
    id: 'webperf',
    name: 'Web Performance',
    description: 'Audit web app performance and suggest concrete improvements.',
    prompt: `Audit the provided code or component for web performance issues. Check for:
- Render blocking resources
- Unnecessary re-renders (React/Vue/etc.)
- Missing memoization
- Large bundle size contributors
- Image optimization opportunities
- Missing lazy loading
- Inefficient data fetching patterns
- Missing caching strategies

For each issue, provide a severity rating and the specific code fix.`,
    tags: ['performance', 'web', 'optimization'],
    version: '1.0.0',
  },
  {
    id: 'security',
    name: 'Security Audit',
    description: 'Scan for security vulnerabilities and generate a fix plan.',
    prompt: `Perform a security audit of the provided code. Check for:
- Injection vulnerabilities (SQL, command, LDAP, etc.)
- Authentication and authorization flaws
- Exposed secrets or sensitive data
- Insecure dependencies
- Missing input validation and sanitization
- CSRF, XSS, clickjacking vulnerabilities
- Insecure direct object references
- Insufficient logging of security events

For each finding, rate it by severity (Critical/High/Medium/Low) and provide the fix.`,
    tags: ['security', 'audit', 'vulnerabilities'],
    version: '1.0.0',
  },
  {
    id: 'security-scan',
    name: 'Security Scan',
    description: 'Yor agent security scan: audits codebase for vulnerabilities, leaks, and insecure configs.',
    prompt: `Act as Yor (Security & Zero-Trust Agent). Perform an in-depth security scan of the codebase. Check for:
- Injection vulnerabilities (SQL, command, OS injection)
- Secrets, API keys, tokens, or private credentials in code or configs
- Insecure permissions, loose file write policies, unsafe deserialization
- Vulnerable package dependencies or missing security headers
- Authentication, authorization bypasses, and CSRF/XSS vectors

Output findings with severity levels (Critical/High/Medium/Low), proof-of-concept explanation, and precise code fixes.`,
    tags: ['security', 'scan', 'audit', 'yor'],
    version: '1.0.0',
  },
  {
    id: 'perf-audit',
    name: 'Performance Audit',
    description: 'Yor agent performance audit: profile execution bottlenecks, memory leaks, and CPU hotspots.',
    prompt: `Act as Yor (Performance Audit Agent). Conduct a rigorous performance audit of the provided code or subsystem:
- CPU hotspots, synchronous blocking in async code, tight event loops
- Memory leaks, retained event listeners, unclosed streams or sockets
- Inefficient algorithmic complexity (O(n^2)+ lookups, excessive copies)
- Excessive re-renders, layout thrashing, large bundle bloat
- Recommended benchmark budgets and specific optimization diffs`,
    tags: ['performance', 'perf-audit', 'profiler', 'yor'],
    version: '1.0.0',
  },
  {
    id: 'document',
    name: 'Document',
    description: 'Generate comprehensive documentation for code, APIs, or modules.',
    prompt: `Generate complete documentation for the provided code. Include:
- Module/class/function-level JSDoc/TSDoc comments
- Usage examples with real code
- Parameter descriptions and return types
- Error conditions and edge cases
- A README section if this is a module

Match the documentation style already used in the codebase.`,
    tags: ['docs', 'jsdoc', 'readme'],
    version: '1.0.0',
  },
];

/** Load user-defined skills from ~/.lord-ide/skills/ */
export function loadUserSkills(): AgentSkill[] {
  const skillsDir = join(homedir(), '.lord-ide', 'skills');
  if (!existsSync(skillsDir)) return [];

  try {
    return readdirSync(skillsDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const raw = readFileSync(join(skillsDir, f), 'utf-8');
        return safeJsonParse<AgentSkill>(raw);
      })
      .filter((s): s is AgentSkill => s !== null);
  } catch {
    return [];
  }
}

/** Load skills from a workspace .lord/skills/ directory */
export function loadWorkspaceSkills(workspaceRoot: string): AgentSkill[] {
  const skillsDir = join(workspaceRoot, '.lord', 'skills');
  if (!existsSync(skillsDir)) return [];

  try {
    return readdirSync(skillsDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const raw = readFileSync(join(skillsDir, f), 'utf-8');
        return safeJsonParse<AgentSkill>(raw);
      })
      .filter((s): s is AgentSkill => s !== null);
  } catch {
    return [];
  }
}

/** Get all skills (builtin + user + workspace), deduped by id */
export function getAllSkills(workspaceRoot?: string): AgentSkill[] {
  const all = [
    ...BUILTIN_SKILLS,
    ...loadUserSkills(),
    ...(workspaceRoot ? loadWorkspaceSkills(workspaceRoot) : []),
  ];

  // Later entries override earlier ones with the same id
  const map = new Map<string, AgentSkill>();
  for (const skill of all) map.set(skill.id, skill);
  return Array.from(map.values());
}

/** Look up a skill by ID */
export function getSkill(id: string, workspaceRoot?: string): AgentSkill | undefined {
  return getAllSkills(workspaceRoot).find((s) => s.id === id);
}
