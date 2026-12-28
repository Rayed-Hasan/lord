# Architecture

This page describes the implementation in `lord-ide/` today. It distinguishes existing code paths from the broader DevOps-first product direction.

## Runtime shape

```text
Electron main process
  ├─ secure preload IPC bridge
  ├─ agent runtime and MCP process manager
  ├─ terminal / testing / DevOps command dispatch
  └─ embedded Next.js renderer server in packaged mode
       └─ apps/web: React IDE shell + local API routes
            ├─ Monaco editor and diagnostics
            ├─ agent SSE route → AgentRuntime
            ├─ file, Git, terminal, LSP, testing, and DevOps routes
            └─ packages used by the renderer and runtime
```

The app is Electron + Next.js + Monaco. `native/lord-zed-core` is a command-line Rust utility invoked by the core package when a binary is available. It implements search, file indexing, simple line-oriented symbol extraction, line-window reads, and line diffs. It is not a GPUI editor or a Zed-derived rendering kernel.

## Packages

| Package | Responsibility in current code |
|---|---|
| `@lord/core` | Shared types/config/events, apply helpers, path and command guards, native Rust bridge, stdio LSP client |
| `@lord/agent-runtime` | Agent sessions, model providers, skills, workspace context/tools, bounded tool-call loop, MCP calls, API registry access |
| `@lord/mcp-hub` | MCP catalog, server lifecycle, stdio tool discovery and invocation, connection pooling |
| `@lord/devops` | Command-backed integrations for containers, Kubernetes/Helm, CI, Terraform/OpenTofu, security, secrets, observability, and FinOps |
| `@lord/testing` | Playwright helpers and runner, Node Testcontainers helpers/runner, .NET `dotnet test` runner and fixture generators |
| `@lord/extensions` | Skill registry, hooks, and extension metadata/lifecycle helpers |
| `@lord/public-apis` | Local API registry search and client snippet generation |
| `@lord/ui` | Shared design-system components and UI utilities |
| `@lord/cli` | `lord` command groups and wrapper around the optional `claw` binary |

## Agent request path

1. `apps/web` posts a user turn to `/api/agent`; the route validates the workspace root and streams server-sent events.
2. `AgentRuntime` attaches requested file contents, builds workspace and running-MCP tool instructions, and calls the selected provider.
3. The runtime parses explicit `<lord_tool>` blocks and handles `read_file`, `list_dir`, `search_workspace`, `propose_edit`, and `mcp_call`. Tool turns are bounded (default: four).
4. File edits are returned as proposals. The UI shows an apply action; it does not write the proposal until the user chooses to apply it.

This is a constrained tool loop, not native model function-calling. The loop currently does not expose every DevOps/test dispatcher action as an agent tool, and there is no persisted lifecycle run artifact spanning change, scan, plan, deployment, and health evidence.

## Workspace and command boundaries

`@lord/core` provides path containment and workspace-root validation. The web routes use these guards for file, Git, terminal, agent, testing, and LSP requests. The desktop terminal applies the same root and command guard before execution. The command guard blocks a small set of obviously destructive command patterns; it is not a general OS sandbox. DevOps action dispatch and MCP child processes still need a broader permission model before treating LORD as a security boundary.

The desktop folder picker adds the selected root to the process allowlist. The web-only folder entry does not itself update that allowlist, so arbitrary workspace selection in browser mode is not equivalent to the desktop path.

## Language support

Monaco handles editing and built-in JavaScript/TypeScript diagnostics. `@lord/core` has a stdio LSP client configured for `typescript-language-server`, `pyright-langserver`, `rust-analyzer`, `gopls`, and `clangd` (C/C++). The API route exposes status, open/change, diagnostics, hover, completion, and definition requests. The editor currently calls the diagnostics path for non-JS languages; completion/hover/definition are not wired into editor interactions. The editor request also omits the selected workspace root, so diagnostics for a custom workspace may resolve against the server default root.

There is not yet a Tree-sitter layer, DevOps language-server set, or cross-language code-to-runtime graph.

## DevOps and security integrations

The DevOps package wraps installed command-line tools and returns typed results for supported actions. The security scanner package currently wraps Trivy image/filesystem/config scans, Checkov directory scans, and Syft SBOM generation. These operations are surfaced through the DevOps dispatcher and panel. Grype, OSV-Scanner, Semgrep, Cosign, Falco, and Tetragon are not currently integrated.

The current report types normalize findings for selected scanners, but there is no common lifecycle record with preserved command, raw report, tool/database version, approval, digest/provenance, and post-deploy signal evidence.

## Build and verification boundaries

The workspace is managed by pnpm and Turbo. Package and UI tests exist, but this document does not imply they were run. `@lord/testing` currently points its integration script at `test/integration`; the tracked integration test is under `tests/integration`, so that command needs correction before it can be relied on.

Release scripts package Electron targets. Packaging configuration and scripts are not evidence that a clean-machine installer has passed acceptance on each OS. See [release packaging](./releasing.md).
