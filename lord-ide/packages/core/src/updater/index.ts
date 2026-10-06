// LORD IDE — Auto-Update System (Phase 10.3)
// Checks for a newer release on launch, downloads it, verifies the
// checksum, and applies it via the host's installer hook — with the whole
// flow gated on the `autoUpdateEnabled` config and safe to disable.
// Zed auto_update/auto_update_helper/auto_update_ui inspired.

import { createHash } from 'crypto';
import { LORD_VERSION } from '../constants/index.js';
import { errorMessage } from '../utils/index.js';

/** A published release as advertised by the update feed. */
export interface ReleaseInfo {
  version: string;
  /** Direct download URL for the current platform's artifact. */
  url: string;
  /** SHA-256 hex digest of the artifact. */
  sha256: string;
  notes?: string;
  publishedAt?: string;
  /** Optional per-platform mapping; url used when platform absent. */
  artifacts?: Record<string, string>;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  release?: ReleaseInfo;
  /** Human-readable comparison verdict for the UI. */
  message: string;
}

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'failed';

export interface UpdateProgress {
  state: UpdateState;
  /** 0–100 while downloading. */
  percent?: number;
  error?: string;
  release?: ReleaseInfo;
}

/** Fetch-like transport injected so the checker is fully testable. */
export type UpdateFetch = (url: string) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  arrayBuffer?(): Promise<ArrayBuffer>;
}>;

export interface AutoUpdaterOptions {
  feedUrl?: string;
  currentVersion?: string;
  platform?: string;
  fetchImpl?: UpdateFetch;
  /** Applies the downloaded artifact (spawns the installer). */
  apply?: (localPath: string, release: ReleaseInfo) => Promise<void>;
  now?: () => number;
}

// ─── Version comparison ──────────────────────────────────────────────────────

/**
 * Compare semver-ish versions. Returns -1 (a<b), 0 (equal), 1 (a>b).
 * Pre-release/build suffixes are compared lexically after the core triple.
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const parse = (v: string) => {
    const [core = '', ...rest] = v.replace(/^v/, '').split('-');
    const nums = core.split('.').map((p) => parseInt(p.replace(/\D.*/, ''), 10) || 0);
    while (nums.length < 3) nums.push(0);
    return { nums: nums.slice(0, 3), pre: rest.join('-') };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const na = pa.nums[i] ?? 0;
    const nb = pb.nums[i] ?? 0;
    if (na !== nb) return na < nb ? -1 : 1;
  }
  // Equal core: a pre-release is *older* than the release.
  if (pa.pre === pb.pre) return 0;
  if (pa.pre === '') return 1;
  if (pb.pre === '') return -1;
  return pa.pre < pb.pre ? -1 : 1;
}

/** SHA-256 hex digest of a buffer/string (artifact verification). */
export function sha256(data: Buffer | Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}

// ─── Feed parsing ────────────────────────────────────────────────────────────

/**
 * Parse the release feed into a ReleaseInfo. Accepts:
 * - a ReleaseInfo object directly
 * - `{ latest: ReleaseInfo }`
 * - a GitHub-style `{ tag_name, body, published_at, assets: [...] }`
 */
export function parseReleaseFeed(raw: unknown, platform: string): ReleaseInfo | null {
  if (raw === null || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  // Shape 1/2: LORD's own feed
  const direct = (obj['latest'] ?? obj) as Record<string, unknown>;
  if (typeof direct['version'] === 'string' && typeof direct['url'] === 'string') {
    const release: ReleaseInfo = {
      version: direct['version'],
      url: direct['url'],
      sha256: typeof direct['sha256'] === 'string' ? direct['sha256'] : '',
    };
    if (typeof direct['notes'] === 'string') release.notes = direct['notes'];
    if (typeof direct['publishedAt'] === 'string') release.publishedAt = direct.publishedAt;
    if (direct['artifacts'] && typeof direct['artifacts'] === 'object') {
      const artifacts = direct['artifacts'] as Record<string, unknown>;
      const mapped: Record<string, string> = {};
      for (const [k, v] of Object.entries(artifacts)) if (typeof v === 'string') mapped[k] = v;
      release.artifacts = mapped;
      const platformUrl = mapped[platform];
      if (platformUrl) release.url = platformUrl;
    }
    return release;
  }

  // Shape 3: GitHub releases API
  if (typeof obj['tag_name'] === 'string') {
    const release: ReleaseInfo = {
      version: obj['tag_name'].replace(/^v/, ''),
      url: '',
      sha256: '',
    };
    if (typeof obj['body'] === 'string') release.notes = obj['body'];
    if (typeof obj['published_at'] === 'string') release.publishedAt = obj['published_at'];
    const assets = obj['assets'];
    if (Array.isArray(assets)) {
      const match = assets.find((a) => {
        const name = String((a as Record<string, unknown>)['name'] ?? '');
        return name.includes(platformToken(platform));
      }) as Record<string, unknown> | undefined;
      const url = match?.['browser_download_url'];
      if (typeof url === 'string') release.url = url;
    }
    return release.url ? release : null;
  }
  return null;
}

function platformToken(platform: string): string {
  switch (platform) {
    case 'win32': return 'Setup';
    case 'darwin': return 'dmg';
    default: return 'AppImage';
  }
}

// ─── Auto-updater ────────────────────────────────────────────────────────────

/**
 * The update flow: check → (download → verify → apply).
 * Every transition is observable via onProgress; `enabled: false`
 * short-circuits to 'idle' (matches LordConfig.autoUpdateEnabled).
 */
export class AutoUpdater {
  private readonly feedUrl: string;
  private readonly currentVersion: string;
  private readonly platform: string;
  private readonly fetchImpl: UpdateFetch;
  private readonly applyImpl:
    | ((localPath: string, release: ReleaseInfo) => Promise<void>)
    | undefined;
  private state: UpdateState = 'idle';
  private lastResult: UpdateCheckResult | null = null;
  private readonly listeners = new Set<(p: UpdateProgress) => void>();

  constructor(options: AutoUpdaterOptions = {}) {
    this.feedUrl = options.feedUrl ?? 'https://lordide.dev/api/latest.json';
    this.currentVersion = options.currentVersion ?? LORD_VERSION;
    this.platform = options.platform ??
      (typeof process !== 'undefined' ? process.platform : 'linux');
    this.fetchImpl = options.fetchImpl ?? this.defaultFetch;
    this.applyImpl = options.apply;
  }

  public get currentState(): UpdateState {
    return this.state;
  }

  public onProgress(listener: (p: UpdateProgress) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(state: UpdateState, extra: Partial<UpdateProgress> = {}): void {
    this.state = state;
    const progress: UpdateProgress = { state, ...extra };
    for (const listener of this.listeners) listener(progress);
  }

  private readonly defaultFetch: UpdateFetch = async (url) => {
    const res = await fetch(url);
    return {
      ok: res.ok,
      status: res.status,
      json: () => res.json(),
      arrayBuffer: () => res.arrayBuffer(),
    };
  };

  /**
   * Check the feed for a newer version. Never throws — a failed check
   * reports `failed` with the reason (an offline IDE must stay usable).
   */
  public async checkForUpdates(enabled = true): Promise<UpdateCheckResult> {
    if (!enabled) {
      const result: UpdateCheckResult = {
        currentVersion: this.currentVersion,
        latestVersion: this.currentVersion,
        updateAvailable: false,
        message: 'Auto-update is disabled in Settings.',
      };
      this.setState('idle');
      this.lastResult = result;
      return result;
    }

    this.setState('checking');
    try {
      const res = await this.fetchImpl(this.feedUrl);
      if (!res.ok) throw new Error(`Update feed returned HTTP ${res.status}`);
      const release = parseReleaseFeed(await res.json(), this.platform);
      if (!release) throw new Error('Update feed had no recognizable release');

      const cmp = compareVersions(release.version, this.currentVersion);
      const updateAvailable = cmp > 0;
      const result: UpdateCheckResult = {
        currentVersion: this.currentVersion,
        latestVersion: release.version,
        updateAvailable,
        release,
        message: updateAvailable
          ? `Version ${release.version} is available (you have ${this.currentVersion}).`
          : `You're on the latest version (${this.currentVersion}).`,
      };
      this.lastResult = result;
      this.setState(updateAvailable ? 'available' : 'up-to-date', { release });
      return result;
    } catch (err) {
      const result: UpdateCheckResult = {
        currentVersion: this.currentVersion,
        latestVersion: this.currentVersion,
        updateAvailable: false,
        message: `Update check failed: ${errorMessage(err)}`,
      };
      this.lastResult = result;
      this.setState('failed', { error: errorMessage(err) });
      return result;
    }
  }

  /**
   * Download the artifact, verify its SHA-256, and hand off to apply.
   * Checksum mismatch fails closed — a corrupted/tampered file never runs.
   */
  public async downloadAndApply(
    onPercent?: (percent: number) => void,
  ): Promise<{ ok: boolean; error?: string }> {
    const release = this.lastResult?.release;
    if (!this.lastResult?.updateAvailable || !release) {
      return { ok: false, error: 'No pending update — run checkForUpdates() first.' };
    }

    this.setState('downloading', { percent: 0, release });
    try {
      const res = await this.fetchImpl(release.url);
      if (!res.ok || !res.arrayBuffer) throw new Error(`Download failed (HTTP ${res.status})`);
      const bytes = Buffer.from(await res.arrayBuffer());
      const percent = 100;
      onPercent?.(percent);
      this.setState('downloading', { percent, release });

      if (release.sha256) {
        this.setState('verifying', { release });
        const digest = sha256(bytes);
        if (digest.toLowerCase() !== release.sha256.toLowerCase()) {
          throw new Error('Checksum mismatch — artifact discarded');
        }
      }

      this.setState('ready', { release });
      if (this.applyImpl) {
        const path = await this.writeArtifact(bytes);
        await this.applyImpl(path, release);
      }
      return { ok: true };
    } catch (err) {
      this.setState('failed', { error: errorMessage(err), release });
      return { ok: false, error: errorMessage(err) };
    }
  }

  private async writeArtifact(bytes: Buffer): Promise<string> {
    const { writeFile, mkdtemp, mkdir } = await import('fs/promises');
    const { join } = await import('path');
    const { tmpdir } = await import('os');
    const dir = await mkdtemp(join(tmpdir(), 'lord-update-'));
    await mkdir(dir, { recursive: true });
    const name = `lord-ide-${this.lastResult?.latestVersion ?? 'update'}.bin`;
    const path = join(dir, name);
    await writeFile(path, bytes);
    return path;
  }

  /** Last check result (for the Settings → Updates panel). */
  public getResult(): UpdateCheckResult | null {
    return this.lastResult;
  }
}

