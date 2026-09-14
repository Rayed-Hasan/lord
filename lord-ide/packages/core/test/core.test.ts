import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  generateId,
  deepClone,
  safeJsonParse,
  truncate,
  formatBytes,
  errorMessage,
  compactObject,
} from '../src/utils/index.js';
import { LordEventBus } from '../src/events/index.js';
import { LordConfigManager, DEFAULT_CONFIG } from '../src/config/index.js';
import { EVENTS } from '../src/constants/index.js';

describe('utils', () => {
  it('generates unique ids', () => {
    const ids = new Set(Array.from({ length: 100 }, () => generateId()));
    expect(ids.size).toBe(100);
  });

  it('deep clones', () => {
    const obj = { a: { b: 1 } };
    const copy = deepClone(obj);
    copy.a.b = 2;
    expect(obj.a.b).toBe(1);
  });

  it('parses json safely', () => {
    expect(safeJsonParse('{"x":1}')).toEqual({ x: 1 });
    expect(safeJsonParse('nope')).toBeNull();
  });

  it('truncates', () => {
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('x'.repeat(50), 10)).toHaveLength(10);
  });

  it('formats bytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('extracts error messages', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
    expect(errorMessage('str')).toBe('str');
  });

  it('compacts objects', () => {
    expect(compactObject({ a: 1, b: undefined, c: null })).toEqual({ a: 1 });
  });
});

describe('LordEventBus', () => {
  it('emits and receives typed events', async () => {
    const bus = new LordEventBus();
    const received: unknown[] = [];
    bus.on(EVENTS.AGENT_MESSAGE, (payload) => received.push(payload));
    await bus.emit(EVENTS.AGENT_MESSAGE, { hello: 'world' });
    expect(received).toHaveLength(1);
  });

  it('once fires a single time', async () => {
    const bus = new LordEventBus();
    let count = 0;
    bus.once(EVENTS.TEST_RUN_START, () => count++);
    await bus.emit(EVENTS.TEST_RUN_START, {});
    await bus.emit(EVENTS.TEST_RUN_START, {});
    expect(count).toBe(1);
  });

  it('unsubscribe works', async () => {
    const bus = new LordEventBus();
    let count = 0;
    const off = bus.on(EVENTS.FILE_EDIT, () => count++);
    off();
    await bus.emit(EVENTS.FILE_EDIT, {});
    expect(count).toBe(0);
  });
});

describe('LordConfigManager', () => {
  it('starts with defaults in a temp dir', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-config-'));
    try {
      const mgr = new LordConfigManager(dir);
      expect(mgr.get().defaultProvider).toBe(DEFAULT_CONFIG.defaultProvider);
      expect(mgr.get().providers[0]?.provider).toBe('lord-free');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists changes to disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-config-'));
    try {
      const mgr = new LordConfigManager(dir);
      mgr.set({ telemetryEnabled: true });
      const reloaded = new LordConfigManager(dir);
      expect(reloaded.get().telemetryEnabled).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
