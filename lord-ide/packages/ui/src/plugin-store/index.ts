// LORD IDE — Plugin Store UI Models (Phase 7.2)
// Data model behind the marketplace panel: a Public segment (featured row +
// category grid + installed strip) and a Personal segment (local/git
// plugins), plus search, filtering, and status badges.
// ZCode Plugin Store Public/Personal segments, Featured, Installed Strip inspired.

export type PluginOrigin = 'builtin' | 'registry' | 'local' | 'git';

export type PluginStatus =
  | 'not-installed'
  | 'installed'
  | 'enabled'
  | 'disabled'
  | 'update-available'
  | 'restorable-builtin'
  | 'orphaned-installed';

export interface StoreEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  category: string;
  /** Aggregate popularity signal (installs + ratings). */
  downloads: number;
  rating: number;
  /** Official LORD-bundled plugins surface first in the store. */
  official?: boolean;
  featured?: boolean;
}

export interface InstalledStripEntry {
  id: string;
  name: string;
  version: string;
  status: PluginStatus;
  /** Installed but newer version exists on the store. */
  latestVersion?: string;
}

export interface PersonalEntry {
  id: string;
  name: string;
  /** Local folder path or git URL. */
  source: string;
  kind: 'local' | 'git';
  status: PluginStatus;
  error?: string;
}

export interface StoreModel {
  public: {
    featured: StoreEntry[];
    categories: Array<{ name: string; count: number }>;
    entries: StoreEntry[];
    installedStrip: InstalledStripEntry[];
  };
  personal: {
    local: PersonalEntry[];
    git: PersonalEntry[];
  };
}

export interface StoreInput {
  catalog: StoreEntry[];
  installed: InstalledStripEntry[];
  personal: PersonalEntry[];
}

/** Build the full store model (featured row, categories, segments). */
export function buildStoreModel(input: StoreInput): StoreModel {
  const { catalog, installed, personal } = input;

  const featured = catalog
    .filter((e) => e.featured || e.official)
    .sort((a, b) => Number(b.official) - Number(a.official) || b.downloads - a.downloads)
    .slice(0, 8);

  const counts = new Map<string, number>();
  for (const entry of catalog) counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
  const categories = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const sortedEntries = [...catalog].sort((a, b) => b.downloads - a.downloads);
  const installedStrip = [...installed].sort((a, b) => {
    const aUpdate = a.status === 'update-available' ? 0 : 1;
    const bUpdate = b.status === 'update-available' ? 0 : 1;
    return aUpdate - bUpdate || a.name.localeCompare(b.name);
  });

  return {
    public: { featured, categories, entries: sortedEntries, installedStrip },
    personal: {
      local: personal.filter((p) => p.kind === 'local'),
      git: personal.filter((p) => p.kind === 'git'),
    },
  };
}

/** Search the catalog by name/description/category. */
export function searchStore(entries: StoreEntry[], query: string): StoreEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter(
    (e) =>
      e.name.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.category.toLowerCase().includes(q) ||
      e.id.toLowerCase().includes(q),
  );
}

/** Filter the catalog by category (`'All'` disables the filter). */
export function filterByCategory(entries: StoreEntry[], category: string): StoreEntry[] {
  if (category === 'All') return entries;
  return entries.filter((e) => e.category === category);
}

/** Status badge shown on a store card. */
export function statusBadge(status: PluginStatus): { label: string; tone: 'primary' | 'success' | 'warning' | 'muted' } {
  switch (status) {
    case 'enabled':
      return { label: 'Enabled', tone: 'success' };
    case 'installed':
      return { label: 'Installed', tone: 'primary' };
    case 'disabled':
      return { label: 'Disabled', tone: 'muted' };
    case 'update-available':
      return { label: 'Update', tone: 'warning' };
    case 'restorable-builtin':
      return { label: 'Restore', tone: 'primary' };
    case 'orphaned-installed':
      return { label: 'Source missing', tone: 'warning' };
    default:
      return { label: 'Install', tone: 'primary' };
  }
}

/**
 * Store-entry actions for the selected plugin: install, enable/disable,
 * update, restore, uninstall — filtered by current status.
 */
export function availableActions(status: PluginStatus): Array<'install' | 'enable' | 'disable' | 'update' | 'restore' | 'uninstall'> {
  switch (status) {
    case 'not-installed':
      return ['install'];
    case 'installed':
      return ['enable', 'uninstall'];
    case 'enabled':
      return ['disable', 'uninstall'];
    case 'disabled':
      return ['enable', 'uninstall'];
    case 'update-available':
      return ['update', 'uninstall'];
    case 'restorable-builtin':
      return ['restore', 'uninstall'];
    case 'orphaned-installed':
      return ['uninstall'];
  }
}
