import { describe, it, expect } from 'vitest';
import {
  validateManifest,
  parseManifest,
  tryParseManifest,
  serializeManifest,
  type PluginManifest,
} from '../src/manifest/index.js';
import {
  expandUserConfig,
  expandManifest,
  collectConfigKeys,
  MissingConfigError,
} from '../src/config/index.js';

const VALID: PluginManifest = {
  id: 'lord.example',
  name: 'Example Plugin',
  version: '1.2.3',
  description: 'An example plugin',
  author: 'LORD IDE Team',
  contributes: {
    skills: [{ id: 'example-skill' }],
    commands: [{ name: 'example', prompt: 'Run ${user_config.endpoint}/v1 with key ${user_config.api_key}' }],
    mcpServers: [
      {
        id: 'example-mcp',
        command: '${user_config.runner}',
        args: ['serve', '${user_config.port:-8080}'],
        env: { API_KEY: '${user_config.api_key}' },
      },
    ],
  },
  userConfig: [
    { key: 'endpoint', label: 'Endpoint', type: 'string', required: true },
    { key: 'api_key', label: 'API Key', type: 'string', required: true },
    { key: 'runner', label: 'Runner', type: 'path', default: 'npx' },
    { key: 'port', label: 'Port', type: 'number', default: '8080' },
  ],
};

describe('plugin manifest system (Phase 7.1)', () => {
  it('accepts a valid manifest', () => {
    expect(validateManifest(VALID)).toEqual([]);
    const parsed = parseManifest(JSON.stringify(VALID));
    expect(parsed.id).toBe('lord.example');
    expect(parsed.contributes.skills).toHaveLength(1);
  });

  it('rejects invalid ids, versions, and missing fields', () => {
    const issues = validateManifest({ id: 'NoDots', version: 'v1', description: '' });
    const fields = issues.map((i) => i.field);
    expect(fields).toContain('id');
    expect(fields).toContain('version');
    expect(fields).toContain('name');
    expect(fields).toContain('description');
  });

  it('detects duplicate skills, commands, mcp servers, and config keys', () => {
    const issues = validateManifest({
      ...VALID,
      contributes: {
        skills: [{ id: 'dup' }, { id: 'dup' }],
        commands: [
          { name: 'c', prompt: 'p' },
          { name: 'c', prompt: 'p' },
        ],
        mcpServers: [
          { id: 'm', command: 'x' },
          { id: 'm', command: 'x' },
        ],
      },
      userConfig: [{ key: 'k', label: 'K', type: 'string' }, { key: 'k', label: 'K2', type: 'string' }],
    });
    expect(issues).toHaveLength(4);
    expect(issues.every((i) => i.message.startsWith('duplicate'))).toBe(true);
  });

  it('parseManifest throws on malformed JSON and invalid content', () => {
    expect(() => parseManifest('not json {')).toThrow('Invalid plugin.json');
    expect(() => parseManifest('{"id":"bad"}')).toThrow(/version/);
    const attempt = tryParseManifest('{"id":"bad"}');
    expect(attempt.manifest).toBeNull();
    expect(attempt.issues.length).toBeGreaterThan(0);
  });

  it('serializes canonically and round-trips', () => {
    const json = serializeManifest(VALID);
    const reparsed = parseManifest(json);
    expect(reparsed).toEqual(VALID);
    expect(json.trimEnd().endsWith('}')).toBe(true);
  });
});

describe('user config expansion (Phase 7.9)', () => {
  it('substitutes values, defaults, and enforces required keys', () => {
    expect(expandUserConfig('to ${user_config.host}', { host: 'api.example.com' })).toBe('to api.example.com');
    expect(expandUserConfig('port ${user_config.port:-8080}', {})).toBe('port 8080');
    expect(() => expandUserConfig('${user_config.missing}', {})).toThrow(MissingConfigError);
    expect(expandUserConfig('${user_config.missing}', {}, { strict: false })).toBe('');
    // empty values fall back to the default
    expect(expandUserConfig('${user_config.port:-8080}', { port: '' })).toBe('8080');
  });

  it('collects referenced config keys from commands and mcp servers', () => {
    const keys = collectConfigKeys(VALID).sort();
    expect(keys).toEqual(['api_key', 'endpoint', 'port', 'runner']);
  });

  it('expands manifests across prompts, args, and env', () => {
    const config = { endpoint: 'https://api.io', api_key: 'sk-test', runner: 'node' };
    const { manifest, missing } = expandManifest(VALID, config);
    expect(missing).toEqual([]);
    expect(manifest.contributes.commands![0]!.prompt).toBe('Run https://api.io/v1 with key sk-test');
    expect(manifest.contributes.mcpServers![0]!.command).toBe('node');
    expect(manifest.contributes.mcpServers![0]!.args).toEqual(['serve', '8080']);
    expect(manifest.contributes.mcpServers![0]!.env!['API_KEY']).toBe('sk-test');
    // original manifest untouched
    expect(VALID.contributes.mcpServers![0]!.args![1]).toBe('${user_config.port:-8080}');
  });

  it('reports missing keys when lenient', () => {
    const { manifest, missing } = expandManifest(VALID, { endpoint: 'x' });
    expect(missing.sort()).toEqual(['api_key', 'runner']);
    expect(manifest.contributes.commands![0]!.prompt).toContain('x');
    expect(manifest.contributes.mcpServers![0]!.command).toBe('');
  });
});
