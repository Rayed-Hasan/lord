# BYOA providers

The agent runtime has provider adapters for Anthropic, OpenAI, Google, Groq, Mistral, Cohere, Ollama, and OpenAI-compatible endpoints, plus `lord-free`.

## Configuration

The IDE settings panel configures the provider for sidebar requests. Provider configuration can also be supplied to `AgentRuntime`:

```ts
import { AgentRuntime } from '@lord/agent-runtime';

const runtime = new AgentRuntime({
  initialProviders: [
    {
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY,
      model: 'gpt-4o',
    },
  ],
});
```

Use a provider’s own supported model identifiers. Local Ollama and custom OpenAI-compatible endpoints use `baseUrl`.

```ts
runtime.setProviderConfig({
  provider: 'ollama',
  baseUrl: 'http://localhost:11434',
  model: 'llama3.2',
});
```

## Runtime behavior

- The runtime constructs a provider on first use and caches it by provider/model.
- Provider failures fall back to `lord-free` and add a note to the reply.
- `lord-free` first requests `LORD_FREE_ENDPOINT` (default: `https://api.lordide.dev/v1/chat/stream`) with a 10-second timeout. If that request fails, it returns a deterministic offline explanation. The fallback is not a local foundation model and does not perform real model reasoning.
- In the web IDE, settings are sent to the local `/api/agent` route as part of each request. Avoid running the development server on an untrusted network; the app’s local API and command routes are intended for a local developer environment.

## Credentials

Provider keys should be treated as secrets. The settings UI stores its settings locally in browser/Electron storage, while the API route receives a provider config for the request. Confirm the current storage and deployment boundary before using sensitive production credentials. MCP server credentials are passed to spawned child processes.
