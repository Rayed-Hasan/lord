# BYOA — Bring Your Own Agent

Use any model you already have. LORD's provider layer speaks nine provider
types; all stream token-by-token into the sidebar, CLI and terminal.

## Configuring providers

**UI:** Settings → Providers → add key + model.

**Config file** (`~/.lord-ide/config.json`):

```jsonc
{
  "defaultProvider": "anthropic",
  "providers": [
    { "provider": "anthropic", "model": "claude-3-5-sonnet-20241022", "apiKey": "sk-ant-..." },
    { "provider": "openai",    "model": "gpt-4o",                     "apiKey": "sk-..." },
    { "provider": "google",    "model": "gemini-2.0-flash",           "apiKey": "..." },
    { "provider": "groq",      "model": "llama-3.3-70b-versatile",    "apiKey": "gsk_..." },
    { "provider": "mistral",   "model": "codestral-latest",           "apiKey": "..." },
    { "provider": "cohere",    "model": "command-r-plus",             "apiKey": "..." },
    { "provider": "ollama",    "model": "qwen2.5-coder",              "baseUrl": "http://localhost:11434" },
    { "provider": "openai-compatible", "model": "your-model", "baseUrl": "http://localhost:1234/v1" }
  ]
}
```

**Programmatic:**

```ts
import { AgentRuntime } from '@lord/agent-runtime';

const runtime = new AgentRuntime();
runtime.setProviderConfig({
  provider: 'openai',
  apiKey: process.env.OPENAI_API_KEY,
  model: 'gpt-4o',
});
```

## Behaviors worth knowing

- **Validation is lazy.** A bad key fails on first use, not at startup.
- **Fallback is automatic.** If your provider errors (network, quota, bad
  key), the runtime retries against LORD Free and prepends a note explaining
  the failure. You're never stuck.
- **Local models are first-class.** Ollama and any OpenAI-compatible server
  (LM Studio, vLLM, llama.cpp) work with zero cloud dependency.
- **Keys stay local.** Config lives in your home directory; nothing is sent
  to LORD's servers except LORD Free traffic itself.

## Free tier

`lord-free` routes to LORD's hosted endpoint when online. With no network it
degrades to an offline mirror that still explains capabilities and next steps
— the IDE remains fully functional offline (skills, MCP filesystem/git tools,
test runners and the API registry all work without a connection).
