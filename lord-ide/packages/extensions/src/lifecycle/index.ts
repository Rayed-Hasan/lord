// LORD IDE — Plugin Lifecycle State Machine (Phase 7.3)
// The full plugin lifecycle: discover → install → configure →
// enable/disable → update → uninstall, plus the two edge states ZCode
// models: `restorable-builtin` (user uninstalled a bundled plugin; it must
// NOT resurrect on restart) and `orphaned-installed` (a local/git source
// disappeared while the plugin was installed).

export type PluginState =
  | 'discovered'
  | 'installing'
  | 'installed'
  | 'configured'
  | 'enabled'
  | 'disabled'
  | 'updating'
  | 'uninstalled'
  | 'restorable-builtin'
  | 'orphaned-installed';

export type PluginOrigin = 'builtin' | 'registry' | 'local' | 'git';

export interface PluginRecord {
  id: string;
  version: string;
  origin: PluginOrigin;
  state: PluginState;
  /** State the plugin should return to when re-enabled/restored. */
  previousState?: PluginState;
  installedVersion?: string;
  source?: string;
  updatedAt: number;
}

export interface LifecycleTransition {
  from: PluginState;
  to: PluginState;
  reason: string;
}

/** Allowed transitions. Anything not listed is rejected. */
export const LIFECYCLE_TRANSITIONS: LifecycleTransition[] = [
  { from: 'discovered', to: 'installing', reason: 'install requested' },
  { from: 'installing', to: 'installed', reason: 'install finished' },
  { from: 'installing', to: 'discovered', reason: 'install failed' },
  { from: 'installed', to: 'configured', reason: 'configuration provided' },
  { from: 'installed', to: 'enabled', reason: 'enabled without configuration' },
  { from: 'configured', to: 'enabled', reason: 'enabled' },
  { from: 'enabled', to: 'disabled', reason: 'disabled by user' },
  { from: 'disabled', to: 'enabled', reason: 're-enabled by user' },
  { from: 'enabled', to: 'updating', reason: 'update requested' },
  { from: 'disabled', to: 'updating', reason: 'update requested' },
  { from: 'updating', to: 'enabled', reason: 'update applied' },
  { from: 'updating', to: 'disabled', reason: 'update applied while disabled' },
  { from: 'updating', to: 'installed', reason: 'update rolled back' },
  // Uninstall fan-out depends on origin — handled in PluginLifecycle.
  { from: 'installed', to: 'uninstalled', reason: 'uninstalled' },
  { from: 'configured', to: 'uninstalled', reason: 'uninstalled' },
  { from: 'enabled', to: 'uninstalled', reason: 'uninstalled' },
  { from: 'disabled', to: 'uninstalled', reason: 'uninstalled' },
  { from: 'discovered', to: 'uninstalled', reason: 'dismissed' },
  // Builtin restore flow
  { from: 'restorable-builtin', to: 'installing', reason: 'restore requested' },
  // Orphan recovery
  { from: 'orphaned-installed', to: 'installed', reason: 'source returned' },
  { from: 'orphaned-installed', to: 'uninstalled', reason: 'removed' },
];

export class LifecycleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LifecycleError';
  }
}

export function canTransition(from: PluginState, to: PluginState): boolean {
  return LIFECYCLE_TRANSITIONS.some((t) => t.from === from && t.to === to);
}

/**
 * Tracks every installed plugin and enforces the transition table.
 * Emits change events for the Plugin Store UI.
 */
export class PluginLifecycle {
  private readonly plugins = new Map<string, PluginRecord>();
  /**
   * Builtins the user explicitly uninstalled. Seeding MUST NOT re-enable
   * them after a restart — only an explicit restore clears the entry.
   */
  private readonly uninstalledBuiltins = new Set<string>();
  private readonly listeners = new Set<(record: PluginRecord, previous: PluginState) => void>();

  public subscribe(listener: (record: PluginRecord, previous: PluginState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public get(id: string): PluginRecord | undefined {
    return this.plugins.get(id);
  }

  public list(filter?: { state?: PluginState; origin?: PluginOrigin }): PluginRecord[] {
    return [...this.plugins.values()].filter(
      (p) =>
        (filter?.state === undefined || p.state === filter.state) &&
        (filter?.origin === undefined || p.origin === filter.origin),
    );
  }

  /** Whether a builtin should be (re)created at startup. */
  public shouldSeedBuiltin(id: string): boolean {
    return !this.uninstalledBuiltins.has(id);
  }

  /** Discover or create a record. Existing records are left untouched. */
  public discover(record: Omit<PluginRecord, 'state' | 'updatedAt'>): PluginRecord {
    const existing = this.plugins.get(record.id);
    if (existing) return existing;
    const created: PluginRecord = { ...record, state: 'discovered', updatedAt: Date.now() };
    this.plugins.set(record.id, created);
    return created;
  }

  /** Seed a bundled plugin, honoring past uninstall decisions. */
  public seedBuiltin(record: Omit<PluginRecord, 'state' | 'updatedAt' | 'origin'>): PluginRecord | null {
    if (!this.shouldSeedBuiltin(record.id)) return null;
    const existing = this.plugins.get(record.id);
    if (existing) return existing;
    const created: PluginRecord = {
      ...record,
      origin: 'builtin',
      state: 'installed',
      updatedAt: Date.now(),
    };
    this.plugins.set(record.id, created);
    return created;
  }

  /** Perform a transition; throws LifecycleError when not allowed. */
  public transition(id: string, to: PluginState): PluginRecord {
    const record = this.plugins.get(id);
    if (!record) throw new LifecycleError(`Unknown plugin: ${id}`);
    if (record.state === to) return record;

    const allowed = canTransition(record.state, to) || this.originOverride(record, to);
    if (!allowed) {
      throw new LifecycleError(`Invalid transition for ${id}: ${record.state} → ${to}`);
    }

    const previous = record.state;
    record.previousState = previous;
    record.state = to;
    record.updatedAt = Date.now();

    if ((to === 'uninstalled' || to === 'restorable-builtin') && record.origin === 'builtin') {
      this.uninstalledBuiltins.add(id);
    }
    if (to === 'installing' && this.uninstalledBuiltins.has(id)) {
      // explicit restore — clear the do-not-seed flag
      this.uninstalledBuiltins.delete(id);
    }

    for (const listener of this.listeners) listener(record, previous);
    return record;
  }

  /** Uninstall fan-out: builtins become restorable, everything else uninstalls. */
  public uninstall(id: string): PluginRecord {
    const record = this.plugins.get(id);
    if (!record) throw new LifecycleError(`Unknown plugin: ${id}`);
    return this.transition(id, record.origin === 'builtin' ? 'restorable-builtin' : 'uninstalled');
  }

  /** Mark a local/git plugin whose source vanished. */
  public markOrphaned(id: string): PluginRecord {
    const record = this.plugins.get(id);
    if (!record) throw new LifecycleError(`Unknown plugin: ${id}`);
    if (record.origin !== 'local' && record.origin !== 'git') {
      throw new LifecycleError(`Only local/git plugins can be orphaned: ${id} (${record.origin})`);
    }
    return this.transition(id, 'orphaned-installed');
  }

  private originOverride(record: PluginRecord, to: PluginState): boolean {
    // Uninstalling a builtin parks it in `restorable-builtin` instead of
    // `uninstalled` — it must be restorable, never resurrect on restart.
    if (record.origin === 'builtin' && to === 'restorable-builtin') {
      return ['discovered', 'installed', 'configured', 'enabled', 'disabled'].includes(record.state);
    }
    // Builtins may skip 'configured' (no required settings).
    if (record.origin === 'builtin' && record.state === 'installed' && to === 'enabled') return true;
    if (record.state === 'restorable-builtin' && to === 'uninstalled') return true;
    // A local/git source vanishing affects any active state.
    if (record.origin === 'local' || record.origin === 'git') {
      if (to === 'orphaned-installed') {
        return ['discovered', 'installed', 'configured', 'enabled', 'disabled'].includes(record.state);
      }
    }
    return false;
  }
}
