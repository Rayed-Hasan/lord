// LORD IDE — AI Provider abstraction layer
// Wraps Anthropic, OpenAI, Google, Groq, Mistral, Cohere, Ollama, and LORD Free

import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import Groq from 'groq-sdk';
import { Ollama } from 'ollama';
import type { ProviderConfig, AgentMessage } from '@lord/core';

export interface StreamChunk {
  delta: string;
  done: boolean;
}

export interface LLMProvider {
  readonly id: string;
  readonly name: string;
  streamChat(
    messages: AgentMessage[],
    systemPrompt: string,
    onChunk: (chunk: StreamChunk) => void,
  ): Promise<void>;
}

const chatHistory = (messages: AgentMessage[]) =>
  messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

// ─── Anthropic ────────────────────────────────────────────────────────────────

export class AnthropicProvider implements LLMProvider {
  readonly id = 'anthropic';
  readonly name = 'Anthropic (Claude)';
  private client: Anthropic;
  private model: string;

  constructor(config: ProviderConfig) {
    if (!config.apiKey) throw new Error('Anthropic provider requires an API key');
    this.client = new Anthropic({ apiKey: config.apiKey });
    this.model = config.model;
  }

  async streamChat(
    messages: AgentMessage[],
    systemPrompt: string,
    onChunk: (chunk: StreamChunk) => void,
  ): Promise<void> {
    const stream = this.client.messages.stream({
      model: this.model,
      max_tokens: 8192,
      system: systemPrompt,
      messages: chatHistory(messages),
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        onChunk({ delta: event.delta.text, done: false });
      }
    }
    onChunk({ delta: '', done: true });
  }
}

// ─── OpenAI / OpenAI-compatible ───────────────────────────────────────────────

export class OpenAIProvider implements LLMProvider {
  readonly id: string;
  readonly name: string;
  private client: OpenAI;
  private model: string;

  constructor(config: ProviderConfig, id = 'openai', name = 'OpenAI (GPT)') {
    if (!config.apiKey && !config.baseUrl) {
      throw new Error('OpenAI provider requires an API key or base URL');
    }
    this.client = new OpenAI({
      apiKey: config.apiKey ?? 'not-needed',
      baseURL: config.baseUrl,
    });
    this.model = config.model;
    this.id = id;
    this.name = name;
  }

  async streamChat(
    messages: AgentMessage[],
    systemPrompt: string,
    onChunk: (chunk: StreamChunk) => void,
  ): Promise<void> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      stream: true,
      messages: [{ role: 'system', content: systemPrompt }, ...chatHistory(messages)],
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content ?? '';
      if (delta) onChunk({ delta, done: false });
    }
    onChunk({ delta: '', done: true });
  }
}

// ─── Google (Gemini) — OpenAI-compatible endpoint ────────────────────────────

export class GoogleProvider extends OpenAIProvider {
  constructor(config: ProviderConfig) {
    if (!config.apiKey) throw new Error('Google provider requires an API key');
    super(
      {
        ...config,
        baseUrl: config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta/openai/',
      },
      'google',
      'Google (Gemini)',
    );
  }
}

// ─── Groq ─────────────────────────────────────────────────────────────────────

export class GroqProvider implements LLMProvider {
  readonly id = 'groq';
  readonly name = 'Groq (Ultra-fast LLM)';
  private client: Groq;
  private model: string;

  constructor(config: ProviderConfig) {
    if (!config.apiKey) throw new Error('Groq provider requires an API key');
    this.client = new Groq({ apiKey: config.apiKey });
    this.model = config.model;
  }

  async streamChat(
    messages: AgentMessage[],
    systemPrompt: string,
    onChunk: (chunk: StreamChunk) => void,
  ): Promise<void> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      stream: true,
      messages: [{ role: 'system', content: systemPrompt }, ...chatHistory(messages)],
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content ?? '';
      if (delta) onChunk({ delta, done: false });
    }
    onChunk({ delta: '', done: true });
  }
}

// ─── Mistral (OpenAI-compatible endpoint) ────────────────────────────────────

export class MistralProvider extends OpenAIProvider {
  constructor(config: ProviderConfig) {
    if (!config.apiKey) throw new Error('Mistral provider requires an API key');
    super(
      { ...config, baseUrl: config.baseUrl ?? 'https://api.mistral.ai/v1' },
      'mistral',
      'Mistral AI',
    );
  }
}

// ─── Cohere (OpenAI-compatible endpoint) ─────────────────────────────────────

export class CohereProvider extends OpenAIProvider {
  constructor(config: ProviderConfig) {
    if (!config.apiKey) throw new Error('Cohere provider requires an API key');
    super(
      { ...config, baseUrl: config.baseUrl ?? 'https://api.cohere.ai/compatibility/v1' },
      'cohere',
      'Cohere',
    );
  }
}

// ─── Ollama (local) ───────────────────────────────────────────────────────────

export class OllamaProvider implements LLMProvider {
  readonly id = 'ollama';
  readonly name = 'Ollama (Local Models)';
  private client: Ollama;
  private model: string;

  constructor(config: ProviderConfig) {
    this.client = new Ollama({ host: config.baseUrl ?? 'http://localhost:11434' });
    this.model = config.model;
  }

  async streamChat(
    messages: AgentMessage[],
    systemPrompt: string,
    onChunk: (chunk: StreamChunk) => void,
  ): Promise<void> {
    const stream = await this.client.chat({
      model: this.model,
      stream: true,
      messages: [
        { role: 'system', content: systemPrompt },
        ...chatHistory(messages),
      ],
    });

    for await (const part of stream) {
      if (part.message?.content) {
        onChunk({ delta: part.message.content, done: false });
      }
    }
    onChunk({ delta: '', done: true });
  }
}

// ─── LORD Free (built-in) ─────────────────────────────────────────────────────
// Routes to LORD's hosted free tier when reachable, and transparently falls
// back to a local offline mirror so the IDE is fully usable with zero network
// and zero API keys.

const LORD_FREE_ENDPOINT =
  process.env.LORD_FREE_ENDPOINT ?? 'https://api.lordide.dev/v1/chat/stream';

export class LordFreeProvider implements LLMProvider {
  readonly id = 'lord-free';
  readonly name = 'LORD Free Agent';

  async streamChat(
    messages: AgentMessage[],
    systemPrompt: string,
    onChunk: (chunk: StreamChunk) => void,
  ): Promise<void> {
    // 1) Try the hosted endpoint
    try {
      await this.tryHosted(messages, systemPrompt, onChunk);
      return;
    } catch {
      // fall through to offline mode
    }

    // 2) Offline mirror — deterministic, useful echo/agent responses
    await this.offlineMirror(messages, systemPrompt, onChunk);
  }

  private async tryHosted(
    messages: AgentMessage[],
    systemPrompt: string,
    onChunk: (chunk: StreamChunk) => void,
  ): Promise<void> {
    const response = await fetch(LORD_FREE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, system: systemPrompt }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok || !response.body) {
      throw new Error(`LORD Free API error: ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      const lines = text.split('\n').filter((l) => l.startsWith('data: '));
      for (const line of lines) {
        const data = line.slice(6);
        if (data === '[DONE]') {
          onChunk({ delta: '', done: true });
          return;
        }
        try {
          const parsed = JSON.parse(data) as { delta?: string };
          if (parsed.delta) onChunk({ delta: parsed.delta, done: false });
        } catch { /* ignore malformed chunks */ }
      }
    }
    onChunk({ delta: '', done: true });
  }

  private async offlineMirror(
    messages: AgentMessage[],
    systemPrompt: string,
    onChunk: (chunk: StreamChunk) => void,
  ): Promise<void> {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    const reply = renderOfflineReply(lastUser?.content ?? '', systemPrompt);
    for (const word of reply.split(/(\s+)/)) {
      onChunk({ delta: word, done: false });
      await new Promise((r) => setTimeout(r, 8));
    }
    onChunk({ delta: '', done: true });
  }
}

function renderOfflineReply(prompt: string, systemPrompt: string): string {
  const agentMatch = systemPrompt.match(/LORD IDE (\w+) Agent/);
  const agent = agentMatch?.[1] ?? 'LORD';
  return [
    `**LORD Free Agent — offline mode** *(no network or API key required)*`,
    ``,
    `You asked: _"${prompt.slice(0, 200)}"_`,
    ``,
    `I'm the ${agent} agent running on LORD's offline mirror. To unlock full model responses:`,
    ``,
    `1. **Settings → Providers** — paste an Anthropic, OpenAI, Google, Groq, Mistral or Cohere key, or`,
    `2. Run a local model with **Ollama** (\`ollama pull llama3.2\`), or`,
    `3. Keep using LORD Free when a network connection is available.`,
    ``,
    `Everything else in the IDE — skills, MCP tools, the test runners and the public API registry — works fully offline.`,
  ].join('\n');
}

// ─── Factory ──────────────────────────────────────────────────────────────────

export function createProvider(config: ProviderConfig): LLMProvider {
  switch (config.provider) {
    case 'anthropic': return new AnthropicProvider(config);
    case 'openai': return new OpenAIProvider(config);
    case 'openai-compatible': return new OpenAIProvider(config, 'openai-compatible', 'Custom (OpenAI-compatible)');
    case 'google': return new GoogleProvider(config);
    case 'groq': return new GroqProvider(config);
    case 'mistral': return new MistralProvider(config);
    case 'cohere': return new CohereProvider(config);
    case 'ollama': return new OllamaProvider(config);
    case 'lord-free': return new LordFreeProvider();
    default:
      throw new Error(`Unsupported provider: ${(config as ProviderConfig).provider}`);
  }
}
