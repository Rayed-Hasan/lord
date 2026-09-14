import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { SkillsRegistry, parseSkillMarkdown, loadShortcutSkills } from '../src/index.js';

describe('parseSkillMarkdown', () => {
  it('parses frontmatter name and description', () => {
    const md = `---
name: my-skill
description: Does a thing well.
---

# My Skill

## Steps
1. Do it
`;
    const skill = parseSkillMarkdown('my-skill', md);
    expect(skill.id).toBe('my-skill');
    expect(skill.name).toBe('my-skill');
    expect(skill.description).toBe('Does a thing well.');
    expect(skill.prompt).toContain('# My Skill');
    expect(skill.prompt).toContain('1. Do it');
  });

  it('handles missing frontmatter', () => {
    const skill = parseSkillMarkdown('bare', '# Just content');
    expect(skill.name).toBe('bare');
    expect(skill.prompt).toContain('Just content');
  });

  it('does not swallow horizontal rules in the body', () => {
    const md = `---\nname: x\ndescription: y\n---\n\nintro\n\n---\n\nafter rule\n`;
    const skill = parseSkillMarkdown('x', md);
    expect(skill.prompt).toContain('---');
    expect(skill.prompt).toContain('after rule');
  });
});

describe('SkillsRegistry with the shipped agent-skills library', () => {
  const registry = new SkillsRegistry();

  it('loads the full agent-skills library', () => {
    const skills = registry.getAvailableSkills();
    expect(skills.length).toBeGreaterThanOrEqual(30);
  });

  it('includes key lifecycle skills', () => {
    for (const id of [
      'spec-driven-development',
      'test-driven-development',
      'code-review-and-quality',
      'security-and-hardening',
      'shipping-and-launch',
      'debugging-and-error-recovery',
    ]) {
      expect(registry.getSkill(id), `missing skill: ${id}`).toBeDefined();
    }
  });

  it('includes LORD shortcut skills with highest precedence', () => {
    expect(registry.getSkill('build')?.author).toBe('LORD IDE Team');
    expect(registry.getSkill('ship')).toBeDefined();
    expect(registry.getSkill('webperf')).toBeDefined();
  });

  it('searches by name and description', () => {
    const results = registry.search('security');
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((s) => s.id === 'security-and-hardening')).toBe(true);
  });
});

describe('custom skills dir', () => {
  it('loads user skills from an arbitrary directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-skills-'));
    try {
      mkdirSync(join(dir, 'custom-one'));
      writeFileSync(
        join(dir, 'custom-one', 'SKILL.md'),
        '---\nname: custom-one\ndescription: A custom skill.\n---\n\nContent here.\n',
      );
      writeFileSync(
        join(dir, 'lord-shortcut.json'),
        JSON.stringify({ id: 'short', name: 'Short', description: 'd', prompt: 'p', tags: [], version: '1.0.0' }),
      );

      const registry = new SkillsRegistry(dir);
      expect(registry.getSkill('custom-one')?.description).toBe('A custom skill.');
      expect(registry.getSkill('short')?.name).toBe('Short');
      expect(registry.getAvailableSkills()).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loadShortcutSkills skips malformed json', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-skills-'));
    try {
      writeFileSync(join(dir, 'bad.json'), '{ not json');
      expect(loadShortcutSkills(dir)).toHaveLength(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
