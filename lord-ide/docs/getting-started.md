# Getting Started with LORD IDE

## Prerequisites

| Tool | Version | Why |
|---|---|---|
| Node.js | 20+ | Runtime for the IDE, agents and build system |
| pnpm | 9+ | Package manager (workspace-aware) |
| Rust | stable | Builds the `claw` CLI agent (optional for dev) |
| Docker | any recent | Testcontainers integration tests (optional) |
| Git | any recent | Source control |

## Quickstart (development)

```bash
git clone https://github.com/lordide/lord-ide.git
cd lord-ide

# Install everything
pnpm install

# Build all packages (core → extensions → mcp-hub → agent-runtime → ...)
pnpm build:packages

# Run the web IDE at http://localhost:3000
pnpm dev:web

# Run the marketing website at http://localhost:3001
pnpm dev:website

# Run the desktop shell (needs the web dev server on :3000, or build:web first)
pnpm dev:desktop
```

## The `claw` CLI agent

```bash
# Build the native claw binary (Rust). Places it on claw-bin/ and
# apps/desktop/resources/bin/ for desktop packaging.
pnpm build:claw

# Chat with LORD agents from any terminal
pnpm --filter @lord/cli build
node packages/cli/dist/bin/lord.js ask "explain this repo" --agent code
node packages/cli/dist/bin/lord.js chat
node packages/cli/dist/bin/lord.js apis weather
node packages/cli/dist/bin/lord.js mcp list
```

`claw` itself is the Rust binary from [claw-code](https://github.com/ultraworkers/claw-code).
LORD's `lord claw …` command delegates to it when installed.

## AI providers (BYOA)

LORD works out of the box with the **free tier** (online, graceful offline fallback).
To use your own models, open **Settings → Providers** in the IDE, or set config:

```jsonc
// ~/.lord-ide/config.json
{
  "defaultProvider": "anthropic",
  "providers": [
    { "provider": "anthropic", "apiKey": "sk-ant-...", "model": "claude-3-5-sonnet-20241022" },
    { "provider": "openai",    "apiKey": "sk-...",     "model": "gpt-4o" },
    { "provider": "ollama",    "baseUrl": "http://localhost:11434", "model": "llama3.2" }
  ]
}
```

Supported: Anthropic, OpenAI, Google Gemini, Groq, Mistral, Cohere, Ollama (local),
any OpenAI-compatible endpoint, LORD Free.

## Testing infrastructure

```bash
pnpm test            # unit tests (vitest, all packages)
pnpm test:e2e        # Playwright end-to-end suites
pnpm test:integration  # Testcontainers-based integration tests (needs Docker)
```

## Project layout

See [architecture.md](./architecture.md) for the full tour of the monorepo.
