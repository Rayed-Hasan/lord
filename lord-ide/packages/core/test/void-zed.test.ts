import { describe, expect, it } from 'vitest';
import { resolve } from 'path';
import {
  decodeLspBuffer,
  encodeLspMessage,
  extractSearchReplaceBlocks,
  fastApply,
  LSP_SERVERS,
  resolveZedCoreBinary,
  rustExtractSymbols,
  rustIndexWorkspace,
  rustRopeSlice,
  rustSearchWorkspace,
} from '../src/index.js';

describe('Void Fast Apply & Zed Rust Speed Engine', () => {
  it('parses and applies Void ORIGINAL/UPDATED blocks via fastApply', () => {
    const llmReply = [
      '<<<<<<< ORIGINAL',
      'const port = 3000;',
      '=======',
      'const port = Number(process.env.PORT ?? 3000);',
      '>>>>>>> UPDATED',
    ].join('\n');

    const blocks = extractSearchReplaceBlocks(llmReply);
    expect(blocks).toHaveLength(1);
    const result = fastApply('export function boot() {\n  const port = 3000;\n  return port;\n}\n', blocks);
    expect(result.failed).toHaveLength(0);
    expect(result.engine).toBe('fast');
    expect(result.newContent).toContain('Number(process.env.PORT ?? 3000)');
  });

  it('runs native Rust search and rope slice when lord-zed-core binary is built', async () => {
    const bin = resolveZedCoreBinary(resolve(process.cwd(), '../..'));
    if (!bin) return; // graceful skip if binary not built on host

    const search = await rustSearchWorkspace(resolve(process.cwd(), 'src'), 'fastApply', 10, bin);
    expect(search?.engine).toBe('rust-zed-core');
    expect(search?.matches.length).toBeGreaterThan(0);

    const slice = await rustRopeSlice(resolve(process.cwd(), 'package.json'), 0, 5, bin);
    expect(slice?.ok).toBe(true);
    expect(slice?.lines.length).toBeGreaterThan(0);

    const idx = await rustIndexWorkspace(resolve(process.cwd(), 'src'), 50, bin);
    expect(idx?.engine).toBe('rust-zed-core');
    expect(idx?.count).toBeGreaterThan(0);

    const syms = await rustExtractSymbols(resolve(process.cwd(), 'src/apply/engine.ts'), bin);
    expect(syms?.some((s) => s.name === 'fastApply')).toBe(true);
  });

  it('frames and decodes LSP Content-Length JSON-RPC messages and configures built-in servers', () => {
    expect(LSP_SERVERS['python']?.command).toBe('pyright-langserver');
    expect(LSP_SERVERS['rust']?.command).toBe('rust-analyzer');
    expect(LSP_SERVERS['go']?.command).toBe('gopls');

    const framed =
      encodeLspMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' }) +
      encodeLspMessage({ jsonrpc: '2.0', method: 'textDocument/publishDiagnostics', params: { uri: 'file:///a.py', diagnostics: [] } });
    const decoded = decodeLspBuffer(Buffer.from(framed, 'utf8'));
    expect(decoded.messages).toHaveLength(2);
    expect(decoded.rest.length).toBe(0);
    expect(decoded.messages[0]?.['method']).toBe('initialize');
  });
});
