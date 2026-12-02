import { describe, expect, it } from 'vitest';
import {
  buildHereticOllamaTarget,
  executeHereticAction,
  generateHereticConfigToml,
  HereticService,
  type HereticExecutor,
} from '../src/heretic/index.js';

function makeExecutor(exitCode = 0): HereticExecutor & {
  calls: Array<{ cmd: string; args: string[]; env?: Record<string, string> }>;
} {
  const calls: Array<{ cmd: string; args: string[]; env?: Record<string, string> }> = [];
  return {
    calls,
    async exec(cmd, args, options) {
      calls.push({
        cmd,
        args,
        ...(options?.env !== undefined ? { env: options.env } : {}),
      });
      return { command: `${cmd} ${args.join(' ')}`, exitCode, stdout: 'ok', stderr: '', durationMs: 5 };
    },
  };
}

describe('Heretic integration', () => {
  it('generates Heretic config.toml for steering profiles', () => {
    const toml = generateHereticConfigToml('noslop', { quantization: '4bit', nTrials: 100 });
    expect(toml).toContain('profile = "noslop"');
    expect(toml).toContain('quantization = "4bit"');
    expect(toml).toContain('n_trials = 100');
  });

  it('builds an Ollama Modelfile and BYOA ProviderConfig for steered models', () => {
    const target = buildHereticOllamaTarget('/models/qwen3-heretic', 'qwen3-heretic:latest', {
      temperature: 0.2,
    });
    expect(target.modelfile).toContain('FROM /models/qwen3-heretic');
    expect(target.modelfile).toContain('PARAMETER temperature 0.2');
    expect(target.providerConfig).toEqual({
      provider: 'ollama',
      model: 'qwen3-heretic:latest',
      baseUrl: 'http://localhost:11434',
      temperature: 0.2,
    });
  });

  it('runs ablate, reproduce, evaluate, and status actions via HereticService', async () => {
    const exec = makeExecutor(0);
    const service = new HereticService(exec);
    expect(await service.isAvailable()).toBe(true);

    await service.ablate('/repo', {
      model: 'Qwen/Qwen3-4B-Instruct-2507',
      profile: 'nosyco',
      quantization: '4bit',
    });
    expect(exec.calls[1]?.cmd).toBe('heretic');
    expect(exec.calls[1]?.args).toEqual(['Qwen/Qwen3-4B-Instruct-2507']);
    expect(exec.calls[1]?.env?.['HERETIC_PROFILE']).toBe('nosyco');
    expect(exec.calls[1]?.env?.['HERETIC_QUANTIZATION']).toBe('4bit');

    await service.reproduce('/repo', 'reproduce.json');
    expect(exec.calls[2]?.args).toEqual(['--reproduce', 'reproduce.json']);

    await service.evaluate('/repo', 'base', 'modified');
    expect(exec.calls[3]?.args).toEqual(['--model', 'base', '--evaluate-model', 'modified']);

    const status = (await executeHereticAction(exec, { action: 'status' })) as {
      available: boolean;
      profiles: string[];
    };
    expect(status.available).toBe(true);
    expect(status.profiles).toContain('default');
    expect(status.profiles).toContain('noslop');
  });
});
