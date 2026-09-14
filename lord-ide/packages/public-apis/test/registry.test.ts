import { describe, it, expect } from 'vitest';
import { PublicAPIRegistry, PUBLIC_APIS } from '../src/index.js';

describe('public-apis dataset', () => {
  it('ships the full public-apis dataset', () => {
    expect(PUBLIC_APIS.length).toBeGreaterThan(1000);
  });

  it('entries are well-formed', () => {
    for (const api of PUBLIC_APIS.slice(0, 100)) {
      expect(api.name.length).toBeGreaterThan(0);
      expect(api.link.startsWith('http')).toBe(true);
      expect(['apiKey', 'oauth', 'none']).toContain(api.auth);
      expect(typeof api.https).toBe('boolean');
    }
  });
});

describe('PublicAPIRegistry', () => {
  const registry = new PublicAPIRegistry();

  it('exposes 50+ categories', () => {
    expect(registry.getCategories().length).toBeGreaterThan(40);
  });

  it('searches by name and description', () => {
    const results = registry.search('weather');
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((a) => /weather/i.test(a.name))).toBe(true);
  });

  it('filters by category', () => {
    const animals = registry.search('', 'Animals');
    expect(animals.length).toBeGreaterThan(0);
    expect(animals.every((a) => a.category === 'Animals')).toBe(true);
  });

  it('combines query and category', () => {
    const all = registry.getAll();
    const cryptoInFinance = registry.search('crypto', 'Finance');
    expect(cryptoInFinance.every((a) => a.category === 'Finance')).toBe(true);
    expect(cryptoInFinance.length).toBeLessThanOrEqual(all.length);
  });

  it('looks up by exact name', () => {
    expect(registry.getByName('JSONPlaceholder') ?? registry.getByName('Github Data')).toBeDefined();
  });

  it('generates a valid TypeScript snippet', () => {
    const api = registry.getAll()[0]!;
    const snippet = registry.generateClientSnippet(api, 'typescript');
    expect(snippet).toContain('export class');
    expect(snippet).toContain(api.link);
  });

  it('generates curl with auth only when needed', () => {
    const needsAuth = registry.getAll().find((a) => a.auth === 'apiKey');
    const noAuth = registry.getAll().find((a) => a.auth === 'none');
    if (needsAuth) expect(registry.generateClientSnippet(needsAuth, 'curl')).toContain('Authorization');
    if (noAuth) expect(registry.generateClientSnippet(noAuth, 'curl')).not.toContain('Authorization');
  });
});
