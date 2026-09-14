// LORD IDE — BYOA: Bring Your Own Agent
// Lets developers plug in any AI model via API key or local endpoint

import type { ProviderConfig, AIProvider } from '@lord/core';
import { LordConfigManager } from '@lord/core';
import { createProvider } from '../providers/index.js';

export interface BYOARegistration {
  provider: AIProvider;
  apiKey?: string;
  baseUrl?: string;
  model: string;
  label?: string;
}

/** Validate a provider config by making a tiny test call */
export async function validateProvider(config: ProviderConfig): Promise<{ valid: boolean; error?: string }> {
  try {
    const provider = createProvider(config);
    let received = false;

    await provider.streamChat(
      [{ id: 'test', role: 'user', content: 'Say "ok"', timestamp: Date.now() }],
      'Respond with just the word: ok',
      (chunk) => { if (chunk.delta) received = true; },
    );

    return { valid: received };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Register a new provider and persist it to config */
export function registerProvider(
  registration: BYOARegistration,
  configManager: LordConfigManager,
): void {
  const config = configManager.get();

  // Remove existing entry for this provider if any
  const filtered = config.providers.filter((p) => p.provider !== registration.provider);

  const newProvider: ProviderConfig = {
    provider: registration.provider,
    model: registration.model,
  };
  if (registration.apiKey !== undefined) newProvider.apiKey = registration.apiKey;
  if (registration.baseUrl !== undefined) newProvider.baseUrl = registration.baseUrl;

  configManager.set({
    providers: [...filtered, newProvider],
    defaultProvider: registration.provider,
  });
}

/** Remove a provider from config */
export function removeProvider(
  provider: AIProvider,
  configManager: LordConfigManager,
): void {
  const config = configManager.get();
  const filtered = config.providers.filter((p) => p.provider !== provider);

  configManager.set({
    providers: filtered,
    defaultProvider: filtered[0]?.provider ?? 'lord-free',
  });
}

/** Get all registered providers */
export function listProviders(configManager: LordConfigManager): ProviderConfig[] {
  return configManager.get().providers;
}

/** Supported provider metadata for the UI */
export const PROVIDER_METADATA = [
  {
    id: 'lord-free' as AIProvider,
    name: 'LORD Free',
    description: 'Built-in free agent. No API key required.',
    website: 'https://lordide.dev',
    requiresKey: false,
    models: ['lord-v1'],
  },
  {
    id: 'anthropic' as AIProvider,
    name: 'Anthropic (Claude)',
    description: 'Claude 3.5 Sonnet, Claude 3 Opus, and more.',
    website: 'https://console.anthropic.com',
    requiresKey: true,
    keyPrefix: 'sk-ant-',
    models: [
      'claude-3-5-sonnet-20241022',
      'claude-3-5-haiku-20241022',
      'claude-3-opus-20240229',
    ],
  },
  {
    id: 'openai' as AIProvider,
    name: 'OpenAI',
    description: 'GPT-4o, o1, o3-mini, and more.',
    website: 'https://platform.openai.com',
    requiresKey: true,
    keyPrefix: 'sk-',
    models: ['gpt-4o', 'gpt-4o-mini', 'o1', 'o1-mini', 'o3-mini'],
  },
  {
    id: 'google' as AIProvider,
    name: 'Google (Gemini)',
    description: 'Gemini 2.0 Flash, Gemini 1.5 Pro, and more.',
    website: 'https://aistudio.google.com',
    requiresKey: true,
    models: ['gemini-2.0-flash-exp', 'gemini-1.5-pro', 'gemini-1.5-flash'],
  },
  {
    id: 'groq' as AIProvider,
    name: 'Groq',
    description: 'Ultra-fast inference — Llama 3.3, Mixtral, and more.',
    website: 'https://console.groq.com',
    requiresKey: true,
    models: ['llama-3.3-70b-versatile', 'mixtral-8x7b-32768', 'llama-3.1-8b-instant'],
  },
  {
    id: 'mistral' as AIProvider,
    name: 'Mistral AI',
    description: 'Mistral Large, Codestral, and more.',
    website: 'https://console.mistral.ai',
    requiresKey: true,
    models: ['mistral-large-latest', 'codestral-latest', 'mistral-small-latest'],
  },
  {
    id: 'ollama' as AIProvider,
    name: 'Ollama (Local)',
    description: 'Run any model locally — Llama, Mistral, Codestral, Qwen, and more.',
    website: 'https://ollama.com',
    requiresKey: false,
    models: ['llama3.2', 'codestral', 'qwen2.5-coder', 'deepseek-r1'],
  },
  {
    id: 'openai-compatible' as AIProvider,
    name: 'Custom (OpenAI-compatible)',
    description: 'Any server that speaks the OpenAI chat completions API.',
    website: '',
    requiresKey: false,
    models: [],
  },
] as const;
