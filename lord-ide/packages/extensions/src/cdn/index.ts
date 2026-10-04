// LORD IDE — CDN Plugin Distribution (Phase 7.4)
// Remote plugin distribution with SHA-256 verified downloads: resolve CDN
// URLs, compare semver versions, verify integrity before anything touches
// disk. Network I/O is injected so the whole path is testable.
// ZCode CDN plugins with SHA-256 inspired.

import { createHash } from 'crypto';
import type { PluginManifest } from '../manifest/index.js';

export const DEFAULT_CDN_BASE = 'https://cdn.lordide.dev/plugins';

/** Resolve the download URL for a plugin version (optional integrity pin). */
export function resolveCdnUrl(
  pluginId: string,
  version: string,
  options: { base?: string; file?: string } = {},
): string {
  const base = (options.base ?? DEFAULT_CDN_BASE).replace(/\/+$/, '');
  const file = options.file ?? 'plugin.tgz';
  return `${base}/${encodeURIComponent(pluginId)}/${encodeURIComponent(version)}/${file}`;
}

/** Standard semver-ish comparison: -1 older, 0 equal, 1 newer. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('-')[0]!.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('-')[0]!.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  // equal core versions: a prerelease is older than a release
  const aPre = a.includes('-');
  const bPre = b.includes('-');
  if (aPre !== bPre) return aPre ? -1 : 1;
  return 0;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export class IntegrityError extends Error {
  constructor(
    public readonly pluginId: string,
    public readonly expected: string,
    public readonly actual: string,
  ) {
    super(`SHA-256 integrity check failed for ${pluginId}: expected ${expected.slice(0, 12)}…, got ${actual.slice(0, 12)}…`);
    this.name = 'IntegrityError';
  }
}

/** The index entry published on the CDN (one per plugin version). */
export interface CdnIndexEntry {
  id: string;
  version: string;
  url: string;
  sha256: string;
  size?: number;
  manifest?: PluginManifest;
}

export interface CdnResponse {
  status: number;
  body: Uint8Array;
}

/** Transport the host injects (fetch, file, test double…). */
export interface CdnTransport {
  get(url: string): Promise<CdnResponse>;
}

/** Thrown when the CDN responds with a non-2xx status. */
export class CdnError extends Error {
  constructor(public readonly url: string, public readonly status: number) {
    super(`CDN request failed (${status}): ${url}`);
    this.name = 'CdnError';
  }
}

export class CdnPluginClient {
  constructor(
    private readonly transport: CdnTransport,
    private readonly options: { base?: string } = {},
  ) {}

  /** Download a plugin archive and verify its SHA-256 before returning it. */
  public async download(
    entry: Pick<CdnIndexEntry, 'id' | 'version' | 'url' | 'sha256'>,
  ): Promise<{ bytes: Uint8Array; sha256: string }> {
    const url =
      entry.url ||
      resolveCdnUrl(entry.id, entry.version, this.options.base !== undefined ? { base: this.options.base } : {});
    const response = await this.transport.get(url);
    if (response.status < 200 || response.status >= 300) {
      throw new CdnError(url, response.status);
    }
    const actual = sha256Hex(response.body);
    const expected = entry.sha256.toLowerCase();
    if (actual !== expected) {
      throw new IntegrityError(entry.id, expected, actual);
    }
    return { bytes: response.body, sha256: actual };
  }

  /**
   * Fetch the plugin index and pick the best entry: exact version when given,
   * otherwise the newest version greater than `newerThan`.
   */
  public async latestEntry(
    index: CdnIndexEntry[],
    pluginId: string,
    options: { version?: string; newerThan?: string } = {},
  ): Promise<CdnIndexEntry | null> {
    const entries = index.filter((e) => e.id === pluginId);
    if (entries.length === 0) return null;

    const sorted = [...entries].sort((a, b) => compareVersions(a.version, b.version));
    if (options.version) {
      return sorted.find((e) => e.version === options.version) ?? null;
    }
    const newest = sorted[sorted.length - 1]!;
    if (options.newerThan && compareVersions(newest.version, options.newerThan) <= 0) {
      return null; // already up to date
    }
    return newest;
  }
}
