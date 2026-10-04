// LORD IDE — @lord/extensions
// Built-in agent skills, personas and reference checklists.
//
// Ships with the full agent-skills library (33 SKILL.md workflows from
// addyosmani/agent-skills, MIT) plus LORD's own shortcut skills (/build,
// /review, /ship, /spec, /simplify, /security, /document, /webperf).
//
// Phase 7 — Plugin Marketplace: manifest system, lifecycle state machine,
// CDN distribution, built-in plugins, and user-config expansion.

export * from './manifest/index.js';
export * from './config/index.js';
export * from './lifecycle/index.js';
export * from './cdn/index.js';
export * from './builtin/index.js';

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import type { AgentSkill } from '@lord/core';
import { safeJsonParse } from '@lord/core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Resolve the packaged skills directory.
 * Works from source (packages/extensions/src), from compiled output
 * (packages/extensions/dist) and from bundled desktop builds where the
 * skills folder sits next to the app.
 */
function resolveSkillsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../skills'),      // dist/
    path.resolve(__dirname, '../../skills'),   // src/
    path.resolve(process.cwd(), 'skills'),     // bundled CWD fallback
    path.resolve((process as NodeJS.Process & { resourcesPath?: string }).resourcesPath ?? process.cwd(), 'skills'), // electron resources
  ];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(path.join(dir, 'spec-driven-development', 'SKILL.md'))) return dir;
    } catch { /* try next */ }
  }
  // Last resort: return the most likely path even if not yet populated
  return path.resolve(__dirname, '../skills');
}

/**
 * Parse a SKILL.md file with YAML-ish frontmatter into an AgentSkill.
 * Deliberately dependency-free: frontmatter in the skills library only uses
 * `name:` and `description:` keys, so a tiny parser is safer than pulling in
 * a YAML dependency chain.
 */
export function parseSkillMarkdown(id: string, markdown: string): AgentSkill {
  const lines = markdown.split('\n');
  let name = id;
  let description = '';
  let inFrontmatter = false;
  let frontmatterClosed = false;
  const promptLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line.trim() === '---') {
      if (!inFrontmatter && i === 0) {
        inFrontmatter = true;
      } else if (inFrontmatter && !frontmatterClosed) {
        inFrontmatter = false;
        frontmatterClosed = true;
      } else {
        promptLines.push(line);
      }
      continue;
    }

    if (inFrontmatter) {
      if (line.startsWith('name:')) name = line.slice(5).trim();
      else if (line.startsWith('description:')) description = line.slice(12).trim();
    } else {
      promptLines.push(line);
    }
  }

  return {
    id,
    name: name || id,
    description: description || `Built-in LORD skill: ${id}`,
    prompt: promptLines.join('\n').trim(),
    tags: ['agent-skills', id.split('-')[0] ?? 'skill'],
    author: 'addyosmani/agent-skills',
    version: '1.0.0',
  };
}

/** Load LORD shortcut skills (*.json next to the SKILL.md library) */
export function loadShortcutSkills(skillsDir: string): AgentSkill[] {
  const out: AgentSkill[] = [];
  try {
    for (const f of fs.readdirSync(skillsDir)) {
      if (!f.endsWith('.json')) continue;
      const raw = fs.readFileSync(path.join(skillsDir, f), 'utf-8');
      const skill = safeJsonParse<AgentSkill>(raw);
      if (skill?.id && skill.prompt) {
        out.push({ ...skill, tags: skill.tags ?? ['lord-shortcut'] });
      }
    }
  } catch { /* skills dir unreadable */ }
  return out;
}

export class SkillsRegistry {
  private skillsDir: string;
  private cache: AgentSkill[] | null = null;

  constructor(customSkillsDir?: string) {
    this.skillsDir = customSkillsDir || resolveSkillsDir();
  }

  /** All skills: agent-skills library + LORD shortcuts, deduped by id */
  public getAvailableSkills(): AgentSkill[] {
    if (this.cache) return this.cache;

    const skills: AgentSkill[] = [];
    try {
      const entries = fs.readdirSync(this.skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const skillPath = path.join(this.skillsDir, entry.name, 'SKILL.md');
        if (!fs.existsSync(skillPath)) continue;
        try {
          const content = fs.readFileSync(skillPath, 'utf-8');
          skills.push(parseSkillMarkdown(entry.name, content));
        } catch { /* skip unreadable skill */ }
      }
    } catch { /* skills dir missing */ }

    // LORD shortcuts take precedence over library entries with the same id
    const map = new Map<string, AgentSkill>();
    for (const s of skills) map.set(s.id, s);
    for (const s of loadShortcutSkills(this.skillsDir)) map.set(s.id, s);

    this.cache = Array.from(map.values()).sort((a, b) => a.id.localeCompare(b.id));
    return this.cache;
  }

  public getSkill(id: string): AgentSkill | undefined {
    return this.getAvailableSkills().find((s) => s.id === id);
  }

  public search(query: string): AgentSkill[] {
    const q = query.toLowerCase().trim();
    if (!q) return this.getAvailableSkills();
    return this.getAvailableSkills().filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }

  public get skillsPath(): string {
    return this.skillsDir;
  }
}
