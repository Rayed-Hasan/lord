import { describe, it, expect, vi } from 'vitest';
import { LordServiceRegistry, createServiceId } from '../src/services/index.js';
import {
  parseUri,
  uriToString,
  uriKey,
  uriBasename,
  uriDirname,
  languageIdForFileName,
  LordTextModel,
  LordModelService,
} from '../src/model/index.js';
import { LordTextBuffer, bufferStats } from '../src/buffer/index.js';
import {
  RpcServer,
  RpcClient,
  RpcParamError,
  createLoopbackTransport,
} from '../src/rpc/index.js';

describe('LordServiceRegistry (Phase 1.3)', () => {
  it('lazily constructs and caches services', () => {
    const reg = new LordServiceRegistry();
    const ICounter = createServiceId<{ value: number }>('counter');
    let constructed = 0;
    reg.register({
      id: ICounter,
      factory: () => {
        constructed++;
        return { value: 42 };
      },
    });

    expect(reg.has(ICounter)).toBe(true);
    expect(reg.isInstantiated(ICounter)).toBe(false);
    const a = reg.get(ICounter);
    const b = reg.get(ICounter);
    expect(constructed).toBe(1);
    expect(a).toBe(b);
    expect(a.value).toBe(42);
  });

  it('supports eager instantiation in dependency order', () => {
    const reg = new LordServiceRegistry();
    const IA = createServiceId<{ name: string }>('a');
    const IB = createServiceId<{ dep: { name: string } }>('b');
    reg.register({ id: IA, factory: () => ({ name: 'A' }), eager: true });
    reg.register({
      id: IB,
      factory: (r) => ({ dep: r.get(IA) }),
      eager: true,
    });
    reg.instantiateAll();
    expect(reg.instantiatedIds).toEqual(['a', 'b']);
    expect(reg.get(IB).dep.name).toBe('A');
  });

  it('disposes in reverse creation order', async () => {
    const reg = new LordServiceRegistry();
    const order: string[] = [];
    const IA = createServiceId<{ dispose(): void }>('a');
    const IB = createServiceId<{ dispose(): void }>('b');
    reg.register({ id: IA, factory: () => ({ dispose: () => order.push('a') }) });
    reg.register({ id: IB, factory: (r) => (r.get(IA), { dispose: () => order.push('b') }) });
    reg.get(IB);
    await reg.disposeAll();
    expect(order).toEqual(['b', 'a']);
    await expect(reg.disposeAll()).resolves.toBeUndefined();
    expect(() => reg.get(IA)).toThrow(/disposed/);
  });

  it('throws for unregistered services', () => {
    const reg = new LordServiceRegistry();
    expect(() => reg.get(createServiceId('nope'))).toThrow(/not registered/);
  });
});

describe('URI & Model system (Phase 1.4)', () => {
  it('parses and serializes URIs', () => {
    const uri = parseUri('file:///home/dev/project/main.ts#L12');
    expect(uri.scheme).toBe('file');
    expect(uri.path).toBe('/home/dev/project/main.ts');
    expect(uri.fragment).toBe('L12');
    expect(uriToString(uri)).toBe('file:///home/dev/project/main.ts#L12');
  });

  it('normalizes windows drive URIs and trailing slashes', () => {
    const uri = parseUri('file:///C:/dev/project/');
    expect(uriKey(uri)).toBe('file://c:/dev/project');
    expect(uriToString({ ...uri, path: uri.path.replace(/\/$/, '') })).toBe('file://C:/dev/project');
  });

  it('throws on malformed URIs', () => {
    expect(() => parseUri('not a uri')).toThrow(/Invalid LORD URI/);
  });

  it('derives basename/dirname and language ids', () => {
    const uri = parseUri('file:///x/y/app.test.ts');
    expect(uriBasename(uri)).toBe('app.test.ts');
    expect(uriDirname(uri)).toBe('/x/y');
    expect(languageIdForFileName('main.rs')).toBe('rust');
    expect(languageIdForFileName('notebook.qmd')).toBe('quarto');
  });

  it('shares one model per URI with refcounting', () => {
    const svc = new LordModelService();
    const uri = parseUri('file:///w/main.ts');
    const m1 = svc.getOrCreate(uri, 'hello'); // service holds ref 1
    svc.addRef(uri); // editor binding → ref 2
    const m2 = svc.getOrCreate(uri);
    expect(m1).toBe(m2);
    svc.releaseRef(uri); // editor unbinds → ref 1, model survives
    expect(svc.get(uri)).toBe(m1);
    svc.releaseRef(uri); // last ref gone → disposed
    expect(svc.get(uri)).toBeUndefined();
  });

  it('edits models with version bumps and change events', () => {
    const model = new LordTextModel(parseUri('untitled://scratch'), 'line1\nline2\nline3');
    const events: number[] = [];
    model.onChange((changes) => events.push(changes.length));

    model.replaceLines(1, 2, ['two!']);
    expect(model.getLine(1)).toBe('two!');
    expect(model.version).toBe(1);

    model.applyEdit(0, 0, 0, 4, 'LINE');
    expect(model.getLine(0)).toBe('LINE1');
    expect(model.version).toBe(2);
    expect(events).toEqual([1, 1]);
    expect(model.content).toBe('LINE1\ntwo!\nline3');
  });
});

describe('LordTextBuffer (Phase 1.5)', () => {
  it('round-trips content through piece table', () => {
    const buf = new LordTextBuffer('alpha\nbeta\ngamma');
    expect(buf.toString()).toBe('alpha\nbeta\ngamma');
    expect(buf.lineCount).toBe(3);
  });

  it('inserts and deletes without rewriting the document', () => {
    const buf = new LordTextBuffer('hello world');
    buf.insert(5, ',');
    expect(buf.toString()).toBe('hello, world');
    buf.delete(0, 7);
    expect(buf.toString()).toBe('world');
    expect(buf.edits).toBe(2);
    expect(buf.length).toBe(5);
  });

  it('replaces ranges spanning nodes', () => {
    const buf = new LordTextBuffer('abcdefghij');
    buf.replace(2, 4, 'XY');
    expect(buf.toString()).toBe('abXYefghij');
    buf.replace(0, 0, '>>');
    expect(buf.toString()).toBe('>>abXYefghij');
    buf.replace(buf.length, buf.length, '<<');
    expect(buf.toString()).toBe('>>abXYefghij<<');
  });

  it('reads a visible window of lines efficiently', () => {
    const content = Array.from({ length: 10_000 }, (_, i) => `line ${i}`).join('\n');
    const buf = new LordTextBuffer(content);
    const window = buf.getLines(5_000, 5_003);
    expect(window.map((l) => l.text)).toEqual(['line 5000', 'line 5001', 'line 5002']);
    expect(bufferStats(buf).lineCount).toBe(10_000);
    expect(bufferStats(buf).charCount).toBe(content.length);
  });

  it('handles heavy fragmented editing', () => {
    const buf = new LordTextBuffer('start');
    for (let i = 0; i < 500; i++) {
      buf.insert(buf.length, `+${i}`);
    }
    expect(buf.toString().startsWith('start+0+1+2')).toBe(true);
    expect(buf.lineCount).toBe(1);
  });
});

describe('RPC bridge (Phase 1.2)', () => {
  function makePair() {
    const { client, server } = createLoopbackTransport(() => {});
    const rpcServer = new RpcServer(server);
    const rpcClient = new RpcClient(client);
    return { rpcServer, rpcClient };
  }

  it('round-trips a request', async () => {
    const { rpcServer, rpcClient } = makePair();
    rpcServer.register('add', (params) => {
      const p = params as { a: number; b: number };
      return p.a + p.b;
    });
    expect(await rpcClient.call<number>('add', { a: 2, b: 3 })).toBe(5);
  });

  it('returns METHOD_NOT_FOUND for unknown methods', async () => {
    const { rpcServer, rpcClient } = makePair();
    await expect(rpcClient.call('nope')).rejects.toThrow(/No handler/);
    rpcServer.dispose();
  });

  it('propagates handler errors and param errors', async () => {
    const { rpcServer, rpcClient } = makePair();
    rpcServer.register('boom', () => {
      throw new Error('kaboom');
    });
    rpcServer.register('bad', () => {
      throw new RpcParamError('missing id');
    });
    await expect(rpcClient.call('boom')).rejects.toThrow('kaboom');
    await expect(rpcClient.call('bad')).rejects.toThrow('missing id');
  });

  it('times out slow calls', async () => {
    const { rpcServer, rpcClient } = makePair();
    rpcServer.register('slow', () => new Promise(() => {}));
    await expect(rpcClient.call('slow', undefined, 25)).rejects.toThrow(/timed out/);
  });

  it('delivers server events to subscribers', async () => {
    const { rpcServer, rpcClient } = makePair();
    const got: unknown[] = [];
    rpcClient.on('lord:test', (p) => got.push(p));
    rpcServer.notify('lord:test', { n: 1 });
    rpcServer.notify('lord:test', { n: 2 });
    expect(got).toEqual([{ n: 1 }, { n: 2 }]);
  });
});
