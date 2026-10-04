import { describe, it, expect } from 'vitest';
import {
  PluginLifecycle,
  canTransition,
  LifecycleError,
} from '../src/lifecycle/index.js';
import { BUILTIN_PLUGINS, getBuiltin, seedBuiltinPlugins } from '../src/builtin/index.js';

function makeLifecycle(): PluginLifecycle {
  return new PluginLifecycle();
}

describe('plugin lifecycle state machine (Phase 7.3)', () => {
  it('walks the full happy path', () => {
    const lifecycle = makeLifecycle();
    lifecycle.discover({ id: 'p1', version: '1.0.0', origin: 'registry' });
    expect(lifecycle.get('p1')!.state).toBe('discovered');

    lifecycle.transition('p1', 'installing');
    lifecycle.transition('p1', 'installed');
    lifecycle.transition('p1', 'configured');
    lifecycle.transition('p1', 'enabled');
    lifecycle.transition('p1', 'disabled');
    lifecycle.transition('p1', 'enabled');
    lifecycle.transition('p1', 'updating');
    lifecycle.transition('p1', 'enabled');

    expect(lifecycle.get('p1')!.state).toBe('enabled');
    expect(lifecycle.get('p1')!.previousState).toBe('updating');
  });

  it('rejects invalid transitions and unknown plugins', () => {
    const lifecycle = makeLifecycle();
    lifecycle.discover({ id: 'p1', version: '1.0.0', origin: 'registry' });
    expect(() => lifecycle.transition('p1', 'enabled')).toThrow(LifecycleError);
    expect(() => lifecycle.transition('p1', 'updating')).toThrow(/Invalid transition/);
    expect(() => lifecycle.transition('nope', 'enabled')).toThrow(/Unknown plugin/);
    expect(canTransition('discovered', 'installing')).toBe(true);
    expect(canTransition('discovered', 'enabled')).toBe(false);
  });

  it('uninstalling a builtin parks it as restorable and blocks reseeding', () => {
    const lifecycle = makeLifecycle();
    seedBuiltinPlugins(lifecycle);
    expect(lifecycle.list({ origin: 'builtin' })).toHaveLength(BUILTIN_PLUGINS.length);

    const record = lifecycle.uninstall('lord.guide');
    expect(record.state).toBe('restorable-builtin');

    // Restart simulation: seeding must NOT resurrect it.
    expect(lifecycle.shouldSeedBuiltin('lord.guide')).toBe(false);
    const seeded = seedBuiltinPlugins(lifecycle);
    expect(seeded).not.toContain('lord.guide');
    expect(seeded).toContain('lord.browser-use');
    // record still parks as restorable for the marketplace
    expect(lifecycle.get('lord.guide')!.state).toBe('restorable-builtin');
  });

  it('restores an uninstalled builtin through the marketplace', () => {
    const lifecycle = makeLifecycle();
    seedBuiltinPlugins(lifecycle);
    lifecycle.uninstall('lord.skill-creator');

    lifecycle.transition('lord.skill-creator', 'installing');
    expect(lifecycle.shouldSeedBuiltin('lord.skill-creator')).toBe(true); // restore cleared the flag
    lifecycle.transition('lord.skill-creator', 'installed');
    lifecycle.transition('lord.skill-creator', 'enabled');
    expect(lifecycle.get('lord.skill-creator')!.state).toBe('enabled');
  });

  it('uninstalls non-builtin plugins completely', () => {
    const lifecycle = makeLifecycle();
    lifecycle.discover({ id: 'third.party', version: '2.0.0', origin: 'registry' });
    lifecycle.transition('third.party', 'installing');
    lifecycle.transition('third.party', 'installed');
    lifecycle.transition('third.party', 'enabled');
    expect(lifecycle.uninstall('third.party').state).toBe('uninstalled');
    expect(lifecycle.shouldSeedBuiltin('third.party')).toBe(true); // rule is builtin-only
  });

  it('marks local/git plugins orphaned when their source vanishes', () => {
    const lifecycle = makeLifecycle();
    lifecycle.discover({ id: 'local.tool', version: '0.1.0', origin: 'local', source: './plugins/tool' });
    lifecycle.transition('local.tool', 'installing');
    lifecycle.transition('local.tool', 'installed');
    lifecycle.transition('local.tool', 'enabled');

    expect(lifecycle.markOrphaned('local.tool').state).toBe('orphaned-installed');
    // recovery when the source returns
    lifecycle.transition('local.tool', 'installed');
    expect(lifecycle.get('local.tool')!.state).toBe('installed');

    // builtin plugins can never be orphaned
    seedBuiltinPlugins(lifecycle);
    expect(() => lifecycle.markOrphaned('lord.guide')).toThrow(/Only local\/git/);
  });

  it('emits change events with the previous state', () => {
    const lifecycle = makeLifecycle();
    const events: Array<{ id: string; from: string; to: string }> = [];
    lifecycle.subscribe((record, previous) => {
      events.push({ id: record.id, from: previous, to: record.state });
    });
    lifecycle.discover({ id: 'p1', version: '1.0.0', origin: 'git', source: 'https://x.git' });
    lifecycle.transition('p1', 'installing');
    lifecycle.transition('p1', 'installed');
    expect(events).toEqual([
      { id: 'p1', from: 'discovered', to: 'installing' },
      { id: 'p1', from: 'installing', to: 'installed' },
    ]);
  });

  it('filters by state and origin', () => {
    const lifecycle = makeLifecycle();
    seedBuiltinPlugins(lifecycle);
    lifecycle.discover({ id: 'third.party', version: '1.0.0', origin: 'registry' });
    expect(lifecycle.list({ origin: 'builtin' })).toHaveLength(BUILTIN_PLUGINS.length);
    expect(lifecycle.list({ state: 'discovered' })).toHaveLength(1);
  });
});

describe('built-in official plugins (Phase 7.5)', () => {
  it('ships the four official plugins with valid structure', () => {
    expect(BUILTIN_PLUGINS.map((p) => p.id).sort()).toEqual([
      'lord.browser-use',
      'lord.document-skills',
      'lord.guide',
      'lord.skill-creator',
    ]);
    for (const manifest of BUILTIN_PLUGINS) {
      expect(manifest.id.startsWith('lord.')).toBe(true);
      expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(manifest.contributes.commands!.length + manifest.contributes.skills!.length).toBeGreaterThan(0);
      expect(getBuiltin(manifest.id)).toBe(manifest);
    }
    expect(getBuiltin('lord.nope')).toBeUndefined();
  });

  it('seeds every builtin into a fresh lifecycle', () => {
    const lifecycle = makeLifecycle();
    const seeded = seedBuiltinPlugins(lifecycle);
    expect(seeded).toHaveLength(BUILTIN_PLUGINS.length);
    for (const id of seeded) {
      expect(lifecycle.get(id)!.state).toBe('installed');
      expect(lifecycle.get(id)!.origin).toBe('builtin');
    }
    // seeding twice is idempotent
    expect(seedBuiltinPlugins(lifecycle)).toHaveLength(BUILTIN_PLUGINS.length);
  });
});
