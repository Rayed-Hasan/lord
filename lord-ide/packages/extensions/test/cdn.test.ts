import { describe, it, expect } from 'vitest';
import {
  resolveCdnUrl,
  compareVersions,
  sha256Hex,
  CdnPluginClient,
  CdnError,
  IntegrityError,
  DEFAULT_CDN_BASE,
  type CdnIndexEntry,
  type CdnTransport,
} from '../src/cdn/index.js';

function transport(body: string | Uint8Array, status = 200): CdnTransport & { seen: string[] } {
  const seen: string[] = [];
  return {
    seen,
    get: async (url: string) => {
      seen.push(url);
      return { status, body: typeof body === 'string' ? new TextEncoder().encode(body) : body };
    },
  };
}

describe('CDN plugin distribution (Phase 7.4)', () => {
  it('resolves CDN URLs with base override and trailing-slash safety', () => {
    expect(resolveCdnUrl('lord.guide', '1.2.3')).toBe(`${DEFAULT_CDN_BASE}/lord.guide/1.2.3/plugin.tgz`);
    expect(resolveCdnUrl('lord.guide', '1.2.3', { base: 'https://cdn.example.com/' })).toBe(
      'https://cdn.example.com/lord.guide/1.2.3/plugin.tgz',
    );
  });

  it('compares semver versions numerically (1.10.0 > 1.2.3)', () => {
    expect(compareVersions('1.10.0', '1.2.3')).toBe(1);
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('0.9.0', '1.0.0')).toBe(-1);
    // prereleases are older than their release
    expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBe(-1);
    expect(compareVersions('2.0.0', '1.9.9')).toBe(1);
  });

  it('computes SHA-256 over bytes', () => {
    expect(sha256Hex(new Uint8Array(0))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('downloads and verifies integrity on success', async () => {
    const bytes = new TextEncoder().encode('plugin archive bytes');
    const client = new CdnPluginClient(transport(bytes));
    const result = await client.download({
      id: 'lord.guide',
      version: '1.0.0',
      url: '',
      sha256: sha256Hex(bytes),
    });
    expect(result.sha256).toBe(sha256Hex(bytes));
    expect(new TextDecoder().decode(result.bytes)).toBe('plugin archive bytes');
  });

  it('rejects tampered downloads with IntegrityError', async () => {
    const client = new CdnPluginClient(transport('evil bytes'));
    await expect(
      client.download({
        id: 'lord.guide',
        version: '1.0.0',
        url: '',
        sha256: 'a'.repeat(64),
      }),
    ).rejects.toThrow(IntegrityError);
  });

  it('surfaces HTTP failures as CdnError', async () => {
    const client = new CdnPluginClient(transport('not found', 404));
    await expect(
      client.download({ id: 'x.y', version: '1.0.0', url: 'https://cdn/x/y/1.0.0/plugin.tgz', sha256: 'b'.repeat(64) }),
    ).rejects.toThrow(CdnError);
  });

  it('picks exact, newest, and newer-than entries from the index', async () => {
    const index: CdnIndexEntry[] = [
      { id: 'a.b', version: '1.0.0', url: '', sha256: '' },
      { id: 'a.b', version: '1.10.0', url: '', sha256: '' },
      { id: 'a.b', version: '1.2.3', url: '', sha256: '' },
      { id: 'c.d', version: '2.0.0', url: '', sha256: '' },
    ];
    const client = new CdnPluginClient(transport('{}'));

    expect((await client.latestEntry(index, 'a.b', { version: '1.2.3' }))!.version).toBe('1.2.3');
    expect((await client.latestEntry(index, 'a.b'))!.version).toBe('1.10.0');
    // up to date → no update
    expect(await client.latestEntry(index, 'a.b', { newerThan: '1.10.0' })).toBeNull();
    // update available
    expect((await client.latestEntry(index, 'a.b', { newerThan: '1.2.3' }))!.version).toBe('1.10.0');
    expect(await client.latestEntry(index, 'missing.id')).toBeNull();
    expect(await client.latestEntry(index, 'a.b', { version: '9.9.9' })).toBeNull();
  });
});
