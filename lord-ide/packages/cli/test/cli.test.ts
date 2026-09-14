import { describe, it, expect } from 'vitest';
import { BUILTIN_COMMANDS, printHelp } from '../src/commands/index.js';
import { ClawAgent } from '../src/claw-agent.js';
import { LordConfigManager } from '@lord/core';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

describe('CLI commands', () => {
  it('registers builtin commands', () => {
    const names = BUILTIN_COMMANDS.map((c) => c.name);
    expect(names).toContain('help');
    expect(names).toContain('agent');
    expect(names).toContain('test');
    expect(names).toContain('mcp');
  });

  it('printHelp runs without throwing', () => {
    expect(() => printHelp()).not.toThrow();
  });

  it('help command executes', async () => {
    const help = BUILTIN_COMMANDS.find((c) => c.name === 'help');
    expect(await help?.action([])).toBeUndefined();
  });
});

describe('ClawAgent', () => {
  it('falls back gracefully when the claw binary is absent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-cli-'));
    try {
      const agent = new ClawAgent(new LordConfigManager(dir));
      const result = await agent.prompt('hello world');
      expect(result.exitCode).toBe(0);
      expect(result.output).toContain('LORD CLI Agent');
      expect(result.output).toContain('hello world');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('healthCheck explains installation when binary is missing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-cli-'));
    try {
      const agent = new ClawAgent(new LordConfigManager(dir));
      const msg = await agent.healthCheck();
      expect(msg).toContain('claw');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
