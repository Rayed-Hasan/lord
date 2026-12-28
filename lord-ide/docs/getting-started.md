# Getting started

## Requirements

| Tool | Needed for |
|---|---|
| Node.js 20+ | Workspace apps and packages |
| pnpm 9+ | Monorepo install and scripts |
| Git | Source-control panel and repository workflows |
| Rust stable | Building the `claw` and `lord-zed-core` binaries |
| Docker | Node/.NET Testcontainers workflows |
| Language servers | Optional diagnostics for languages supported by the LSP client |

## Run the IDE in development

From the repository’s `lord-ide` directory:

```bash
pnpm install
pnpm build:packages
pnpm dev:web
```

The IDE renderer is at `http://localhost:3000`. To open the Electron shell, leave the web server running and start this in a second terminal:

```bash
pnpm dev:desktop
```

The desktop development command loads the renderer from `localhost:3000`. The website is separate and runs at `http://localhost:3001`:

```bash
pnpm dev:website
```

## Providers

Open Settings → Providers to configure a model provider. Supported provider adapters in the runtime include Anthropic, OpenAI, Google, Groq, Mistral, Cohere, Ollama, and OpenAI-compatible endpoints. `lord-free` tries LORD’s hosted endpoint and falls back to a deterministic offline explanatory response if the request fails. The offline fallback is not a local generative model.

See [BYOA](./byoa.md) for configuration details.

## Rust utilities

`pnpm build:claw` invokes the claw build script. The desktop app can also use a `claw` binary staged in its resources. `lord-zed-core` is a separate small utility binary for search/index/symbol/diff operations. Neither binary replaces the TypeScript agent runtime or provides a GPUI editor.

## Tests

```bash
pnpm test
pnpm test:e2e
pnpm test:integration
```

The integration test script currently has a path mismatch; see [Testing](./testing.md) before relying on its result.

## Workspace layout

See [Architecture](./architecture.md) for package responsibilities, request paths, language support, and implementation limits.
