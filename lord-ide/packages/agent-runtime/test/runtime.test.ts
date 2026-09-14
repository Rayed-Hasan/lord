import { describe, it, expect, afterEach } from 'vitest';
import { AgentRuntime } from '../src/index.js';
import { createProvider, LordFreeProvider } from '../src/providers/index.js';

describe('AgentRuntime sessions', () => {
  let runtime: AgentRuntime;
  afterEach(async () => {
    await runtime?.dispose();
  });

  it('creates and lists sessions', () => {
    runtime = new AgentRuntime();
    const s = runtime.createSession('code');
    expect(s.id).toBeTruthy();
    expect(s.agentType).toBe('code');
    expect(runtime.listSessions()).toHaveLength(1);
    runtime.closeSession(s.id);
    expect(runtime.listSessions()).toHaveLength(0);
  });

  it('exposes the full skills library and public APIs', () => {
    runtime = new AgentRuntime();
    expect(runtime.getSkills().length).toBeGreaterThan(30);
    expect(runtime.publicApis.count).toBeGreaterThan(1000);
  });

  it('streams an offline reply from the free provider when no network', async () => {
    runtime = new AgentRuntime();
    const session = runtime.createSession('code', 'lord-free');
    const chunks: string[] = [];
    const msg = await runtime.sendMessage(session.id, 'hello world', undefined, (c) => {
      if (c.delta) chunks.push(c.delta);
    });
    expect(msg.role).toBe('assistant');
    expect(msg.content.length).toBeGreaterThan(20);
    expect(chunks.join('')).toBe(msg.content);
  }, 20_000);

  it('injects active skill prompt when requested', async () => {
    runtime = new AgentRuntime();
    const session = runtime.createSession('code', 'lord-free');
    // We can't inspect the system prompt directly, but a valid skill must not throw
    const msg = await runtime.sendMessage(session.id, 'make a spec', { skill: 'spec-driven-development' });
    expect(msg.content).toBeTruthy();
  }, 20_000);

  it('falls back to LORD Free when a BYOA provider is unreachable', async () => {
    runtime = new AgentRuntime();
    runtime.setProviderConfig({
      provider: 'openai',
      apiKey: 'sk-invalid',
      baseUrl: 'http://127.0.0.1:1', // closed port — immediate failure
      model: 'gpt-4o',
    });
    const session = runtime.createSession('code', 'openai');
    const msg = await runtime.sendMessage(session.id, 'ping');
    expect(msg.content).toContain('Falling back to LORD Free');
  }, 30_000);
});

describe('provider factory', () => {
  it('creates each provider type', () => {
    expect(createProvider({ provider: 'lord-free', model: 'lord-v1' })).toBeInstanceOf(LordFreeProvider);
    expect(() => createProvider({ provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' })).toThrow(/API key/);
    expect(() => createProvider({ provider: 'openai', model: 'gpt-4o' })).toThrow(/API key/);
    expect(() => createProvider({ provider: 'groq', model: 'llama-3.3-70b-versatile' })).toThrow(/API key/);
    expect(() => createProvider({ provider: 'mistral', model: 'mistral-large-latest' })).toThrow(/API key/);
    expect(() => createProvider({ provider: 'cohere', model: 'command-r-plus' })).toThrow(/API key/);
    expect(() => createProvider({ provider: 'google', model: 'gemini-2.0-flash' })).toThrow(/API key/);
    expect(createProvider({ provider: 'ollama', model: 'llama3.2' })).toBeTruthy();
    expect(createProvider({ provider: 'openai-compatible', model: 'm', baseUrl: 'http://localhost:9' })).toBeTruthy();
  });

  it('rejects unknown providers', () => {
    expect(() => createProvider({ provider: 'skynet' as never, model: 'x' })).toThrow(/Unsupported provider/);
  });
});
