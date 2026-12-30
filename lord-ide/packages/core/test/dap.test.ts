import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { DapClient } from '../src/index.js';

const FAKE_ADAPTER = `
let buf = Buffer.alloc(0);
let outSeq = 1;
const send = (msg) => {
  const json = JSON.stringify(msg);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(json, 'utf8') + '\\r\\n\\r\\n' + json);
};
process.stdin.on('data', (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  for (;;) {
    const h = buf.indexOf('\\r\\n\\r\\n');
    if (h < 0) return;
    const head = buf.subarray(0, h).toString('utf8');
    const m = /Content-Length:\\s*(\\d+)/i.exec(head);
    if (!m) { buf = buf.subarray(h + 4); continue; }
    const len = Number(m[1]);
    const start = h + 4;
    if (buf.length < start + len) return;
    const body = buf.subarray(start, start + len).toString('utf8');
    buf = buf.subarray(start + len);
    const msg = JSON.parse(body);
    if (msg.type === 'request') {
      send({ seq: outSeq++, type: 'response', request_seq: msg.seq, success: true, command: msg.command, body: { echo: msg.command, args: msg.arguments } });
      if (msg.command === 'initialize') {
        send({ seq: outSeq++, type: 'event', event: 'initialized' });
      }
      if (msg.command === 'disconnect') {
        setTimeout(() => process.exit(0), 10);
      }
    }
  }
});
`;

describe('dap client', () => {
  let dir: string;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('performs the initialize handshake and receives events', async () => {
    dir = await mkdtemp(join(tmpdir(), 'lord-dap-'));
    const adapterPath = join(dir, 'fake-adapter.cjs');
    await writeFile(adapterPath, FAKE_ADAPTER, 'utf8');

    const client = new DapClient({ command: process.execPath, args: [adapterPath], requestTimeoutMs: 5_000 });
    const events: string[] = [];
    client.onEvent((m) => events.push(String(m.event ?? m.command)));

    await client.start();
    const caps = (await client.request('initialize', { clientID: 'test' })) as { echo?: string };
    expect(caps.echo).toBe('initialize');
    await new Promise((r) => setTimeout(r, 100));
    expect(events).toContain('initialized');

    const threads = (await client.request('threads')) as { echo?: string };
    expect(threads.echo).toBe('threads');

    await client.stop();
    expect(client.state).toBe('stopped');
  });

  it('rejects requests after stop', async () => {
    dir = await mkdtemp(join(tmpdir(), 'lord-dap-'));
    const adapterPath = join(dir, 'fake-adapter.cjs');
    await writeFile(adapterPath, FAKE_ADAPTER, 'utf8');

    const client = new DapClient({ command: process.execPath, args: [adapterPath], requestTimeoutMs: 5_000 });
    await client.start();
    await client.stop();
    await expect(client.request('threads')).rejects.toThrow(/not running/);
  });
});
