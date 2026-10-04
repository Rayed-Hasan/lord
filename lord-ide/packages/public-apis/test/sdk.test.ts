import { describe, it, expect } from 'vitest';
import { generateTypedSdk, generateSdkPackageJson, PublicAPIRegistry } from '../src/index.js';

describe('typed SDK generation (Phase 7.8)', () => {
  const registry = new PublicAPIRegistry();

  it('generates a typed client module for an API with apiKey auth', () => {
    const api = registry.getByName('IPstack')!;
    expect(api).toBeDefined();
    const sdk = generateTypedSdk(api);

    expect(sdk).toContain('export class IPstackClient');
    expect(sdk).toContain('export interface IPstackOptions');
    expect(sdk).toContain("headers['Authorization'] = `Bearer ${this.options.apiKey}`");
    expect(sdk).toContain('export interface IPstackRequest');
    expect(sdk).toContain('async request<T = unknown>');
    expect(sdk).toContain('IPstackError');
    expect(sdk).toContain(api.link);
  });

  it('omits auth headers for APIs that need none', () => {
    const api = registry.getAll().find((a) => a.auth === 'none')!;
    const sdk = generateTypedSdk(api);
    expect(sdk).not.toContain('Authorization');
    expect(sdk).toContain('export class');
  });

  it('emits a package.json snippet that parses', () => {
    const api = registry.getByName('IPstack')!;
    const pkg = JSON.parse(generateSdkPackageJson(api));
    expect(pkg.name).toBe('ipstack-client');
    expect(pkg.type).toBe('module');
    expect(pkg.types).toBe('./client.ts');
  });

  it('search and relevance ranking still work with the registry', () => {
    const results = registry.search('weather');
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((r) => r.name.toLowerCase().includes('weather'))).toBe(true);
    expect(registry.count).toBeGreaterThan(1400);
  });
});
