import { describe, it, expect } from 'vitest';
import {
  buildStoreModel,
  searchStore,
  filterByCategory,
  statusBadge,
  availableActions,
  type StoreEntry,
  type InstalledStripEntry,
  type PersonalEntry,
} from '../src/plugin-store/index.js';

const CATALOG: StoreEntry[] = [
  { id: 'lord.guide', name: 'LORD Guide', version: '1.0.0', description: 'IDE documentation', category: 'Official', downloads: 5000, rating: 4.8, official: true, featured: true },
  { id: 'lord.browser-use', name: 'Browser Use', version: '1.0.0', description: 'Autonomous browser agent', category: 'Official', downloads: 4000, rating: 4.7, official: true },
  { id: 'acme.git-tools', name: 'Git Tools', version: '2.1.0', description: 'Extra git helpers', category: 'DevOps', downloads: 900, rating: 4.1 },
  { id: 'acme.db-client', name: 'DB Client', version: '0.9.0', description: 'Database integrations', category: 'DevOps', downloads: 300, rating: 3.9, featured: true },
  { id: 'acme.theme-pack', name: 'Theme Pack', version: '1.4.2', description: 'More themes', category: 'Themes', downloads: 1500, rating: 4.5 },
];

const INSTALLED: InstalledStripEntry[] = [
  { id: 'lord.guide', name: 'LORD Guide', version: '1.0.0', status: 'enabled' },
  { id: 'acme.git-tools', name: 'Git Tools', version: '2.1.0', status: 'update-available', latestVersion: '2.2.0' },
  { id: 'acme.db-client', name: 'DB Client', version: '0.9.0', status: 'disabled' },
];

const PERSONAL: PersonalEntry[] = [
  { id: 'local.plugin', name: 'Local Plugin', source: './plugins/local', kind: 'local', status: 'enabled' },
  { id: 'git.plugin', name: 'Git Plugin', source: 'https://github.com/x/y.git', kind: 'git', status: 'installed' },
  { id: 'git.broken', name: 'Broken Git', source: 'https://github.com/gone/repo.git', kind: 'git', status: 'orphaned-installed', error: 'source unreachable' },
];

describe('plugin store models (Phase 7.2)', () => {
  const model = buildStoreModel({ catalog: CATALOG, installed: INSTALLED, personal: PERSONAL });

  it('builds the public segment with official-first featured row', () => {
    expect(model.public.featured.length).toBeGreaterThan(0);
    expect(model.public.featured[0]!.id).toBe('lord.guide'); // official sorts first
    expect(model.public.featured.some((e) => e.id === 'acme.db-client')).toBe(true); // featured flag
    expect(model.public.featured.some((e) => e.id === 'acme.git-tools')).toBe(false);
  });

  it('aggregates categories by count then name', () => {
    const categories = model.public.categories;
    expect(categories.find((c) => c.name === 'Official')!.count).toBe(2);
    expect(categories.find((c) => c.name === 'DevOps')!.count).toBe(2);
    expect(categories.map((c) => c.name)).toEqual(['DevOps', 'Official', 'Themes']);
  });

  it('sorts catalog by popularity and the installed strip updates-first', () => {
    expect(model.public.entries[0]!.id).toBe('lord.guide');
    expect(model.public.entries[4]!.id).toBe('acme.db-client');
    expect(model.public.installedStrip[0]!.status).toBe('update-available');
    expect(model.public.installedStrip.map((s) => s.id)).toEqual([
      'acme.git-tools',
      'acme.db-client',
      'lord.guide',
    ]);
  });

  it('splits the personal segment into local and git', () => {
    expect(model.personal.local.map((p) => p.id)).toEqual(['local.plugin']);
    expect(model.personal.git.map((p) => p.id)).toEqual(['git.plugin', 'git.broken']);
  });

  it('searches and filters the catalog', () => {
    expect(searchStore(CATALOG, 'browser').map((e) => e.id)).toEqual(['lord.browser-use']);
    expect(searchStore(CATALOG, 'devops')).toHaveLength(2);
    expect(searchStore(CATALOG, '')).toHaveLength(CATALOG.length);
    expect(filterByCategory(CATALOG, 'Themes').map((e) => e.id)).toEqual(['acme.theme-pack']);
    expect(filterByCategory(CATALOG, 'All')).toHaveLength(CATALOG.length);
  });

  it('maps statuses to badges and actions', () => {
    expect(statusBadge('enabled').label).toBe('Enabled');
    expect(statusBadge('enabled').tone).toBe('success');
    expect(statusBadge('update-available').tone).toBe('warning');
    expect(statusBadge('restorable-builtin').label).toBe('Restore');
    expect(statusBadge('orphaned-installed').label).toBe('Source missing');
    expect(statusBadge('not-installed').label).toBe('Install');

    expect(availableActions('not-installed')).toEqual(['install']);
    expect(availableActions('enabled')).toEqual(['disable', 'uninstall']);
    expect(availableActions('update-available')).toEqual(['update', 'uninstall']);
    expect(availableActions('restorable-builtin')).toEqual(['restore', 'uninstall']);
    expect(availableActions('orphaned-installed')).toEqual(['uninstall']);
  });
});
