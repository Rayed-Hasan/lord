# LORD IDE

LORD is a local developer and DevOps environment. It combines a code workspace with agent sessions, terminal and Git access, tests, MCP integrations, and infrastructure tooling. The longer-term product goal is to make a code change and its operational impact reviewable in one workflow.

## Current application

- Electron desktop shell with a Next.js renderer and Monaco editor.
- Workspace file browsing, save, search, Git status/diff/stage/commit, and integrated terminal.
- Architect, Code, Test, DevOps, and Research agent roles with streaming responses and configurable model providers.
- Workspace-scoped agent read/list/search tools and proposed edits that the user can review and apply.
- MCP server catalog and stdio lifecycle/tool-call support for servers started by the user.
- DevOps modules for Kubernetes, Helm, Docker, CI, Terraform/OpenTofu, secrets, observability, FinOps, and security scans.
- Playwright helpers, Node Testcontainers support, and a .NET test runner with fixture-generation helpers.
- A generic stdio LSP client configured for TypeScript/JavaScript, Python, Rust, Go, C, and C++.
- A small Rust utility for workspace search/indexing, simple symbol extraction, line reads, and line diffs.

## Important implementation boundaries

The current editor is Electron + Monaco. The Rust utility is not GPUI and does not render the editor. LSP executables are discovered through the local environment and are not bundled. The current language-server set does not yet cover the DevOps-focused languages HCL, YAML/Kubernetes, Dockerfile, Rego, shell, SQL, PromQL, or LogQL.

Agents can inspect workspace files, search, propose edits, and call tools from running MCP servers. DevOps integrations exist as package/UI actions, but the agent runtime does not yet expose all of them as typed, risk-tiered tools in a persisted lifecycle run. LORD does not yet provide a unified run record containing changes, checks, deployment approval, provenance, and post-deploy evidence.

## Quick start

Requirements: Node.js 20+, pnpm 9+, and Git. Start Docker for Testcontainers. Install any language servers you want LORD to use separately.

```bash
pnpm install
pnpm build:packages
pnpm dev:web
```

Open `http://localhost:3000`. To launch Electron, keep the web IDE running and use a second terminal:

```bash
pnpm dev:desktop
```

The marketing website runs at `http://localhost:3001` with `pnpm dev:website`.

## Workspace commands

| Command | Purpose |
|---|---|
| `pnpm build` | Build Turbo tasks in the workspace |
| `pnpm build:packages` | Build package projects |
| `pnpm build:web` | Build the web renderer |
| `pnpm test` | Run package test scripts through Turbo |
| `pnpm test:e2e` | Run Playwright end-to-end tests |
| `pnpm test:integration` | Invoke the configured Testcontainers integration script; see [testing](docs/testing.md) for its current path mismatch |
| `pnpm release:win` | Package Windows desktop targets |
| `pnpm release:mac` | Package macOS desktop targets |
| `pnpm release:linux` | Package Linux desktop targets |

## Documentation

- [Getting started](docs/getting-started.md)
- [Architecture and implementation boundaries](docs/architecture.md)
- [Agents and workspace tools](docs/agents.md)
- [BYOA providers](docs/byoa.md)
- [MCP hub](docs/mcp-hub.md)
- [Testing](docs/testing.md)
- [CLI](docs/CLI.md)
- [Release packaging](docs/releasing.md)
- [Public API registry](docs/public-apis.md)
- [Skills](docs/SKILLS.md)

The root [project README](../README.md) summarizes product direction and current gaps. The canonical code-backed status is in [`.planning/PROJECT.md`](../.planning/PROJECT.md).
