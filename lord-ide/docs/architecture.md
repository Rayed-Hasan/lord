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
Rust + GPUI native editor (experimental; dev/flag-gated, see below)
  ├─ rope-backed editor buffers and viewport rendering
  ├─ workspace tree, tabs/splits, and independent panels
  └─ HTTP adapters to the embedded renderer's existing local API routes
```

**Product UI decision:** Electron + Next.js + Monaco is the single product interface (the same architecture as VS Code/Cursor/Windsurf/Trae). The GPUI native editor is an experimental performance surface only — it is hidden from the packaged View menu and its IPC entry point unless `NODE_ENV=development` or `LORD_ENABLE_NATIVE_EDITOR=1` is set. The Rust `lord-zed-core` engine (rope buffers, workspace index, search, service client) remains the shared performance layer regardless of which UI consumes it.

Electron + Next.js + Monaco remains the default product shell and renderer. `native/lord-zed-core` now contains the existing command-line Rust utility, a reusable Rust editor-core library, and a GPUI native editor executable. The editor core owns in-memory editing (rope-backed buffers, atomic edit transactions, undo/redo, save-state tracking, UTF-8/UTF-16 BOM-aware file bytes, original line-ending preservation, Unicode grapheme cursor movement, and line-window reads). The GPUI app provides a workspace tree, tabs and split panes, file save, search, Git, terminal/task execution, tests, diagnostics, and an agent panel through local web API routes. It is an initial native surface, not a replacement for Monaco yet: syntax highlighting, native IME/composition, and full selection/caret rendering still need implementation and validation.

## Native editor boundary

The editor core is intentionally independent of filesystem access, agent runtime, Git, terminal, diagnostics providers, and DevOps actions. Consumers open bytes through `EditorBuffer::from_bytes`, apply byte-offset `Edit` transactions, request `line_window` slices for viewport rendering, and serialize with `to_bytes`; edits use UTF-8 byte offsets and must land on character boundaries. `line_for_byte_offset` and `byte_offset_for_line` provide line/offset mapping. Cursor movement is grapheme-aware. UTF-8, UTF-8 with BOM, and BOM-marked UTF-16 LE/BE are supported; detected CR, LF, and CRLF terminators are retained per line through edits and undo/redo. New LF edits adopt the buffer's predominant line-ending style.

The Electron `window.lord` bridge in [`apps/desktop/src/preload.ts`](../apps/desktop/src/preload.ts) exposes workspace selection, native-editor launch, agent sessions/streaming, MCP controls, terminal commands, testing, DevOps/Heretic actions, and public-API search. Electron passes the selected workspace and the embedded Next server's actual loopback URL to the native process; development mode uses `http://127.0.0.1:3000`. The Rust `LordServiceClient` adapts the typed `ServiceAction` contract to the existing `/api/workspace`, `/api/terminal`, `/api/testing`, `/api/lsp`, and `/api/agent` HTTP routes. The GPUI app and Rust CLI both use this client, so service execution shares the web server's agent, Git, terminal, diagnostics, and runner implementations rather than duplicating them.

The CLI accepts the same tagged JSON action used by the Rust client on stdin: `lord-zed-core service http://127.0.0.1:3000` with a request such as `{"action":"gitStatus","root":"C:\\work\\repo"}`. Supported `action` values are `search`, `gitStatus`, `gitDiff`, `gitStage`, `gitUnstage`, `gitCommit`, `terminal`, `test`, `diagnostics`, and `agent`; their payload fields and HTTP endpoint mappings are defined by `ServiceAction` in `native/lord-zed-core/src/native_services.rs`. Only loopback HTTP(S) origins are accepted. The JSON contract is documented and typed on Rust callers, but it is not yet generated from a language-neutral schema, and desktop IPC methods are not yet all routed through it.

Build the native executable from `lord-ide/` with `cargo build --manifest-path native/lord-zed-core/Cargo.toml --bin lord-native-editor`, or run `npm run build:native` in `apps/desktop` to build and copy it to `resources/bin`. The Electron View menu exposes **Open Native Editor (Experimental)** only in development or when `LORD_ENABLE_NATIVE_EDITOR=1`. Native packaging currently supports the host OS only; cross-compilation and clean-machine installer acceptance remain outstanding.

Run `cargo run --release --manifest-path native/lord-zed-core/Cargo.toml --example editor_bench` from `lord-ide/` to measure median open, edit, viewport, undo, and save timings on a generated 24 MB / 1,000,001-line fixture. The latest multi-run baseline on this Windows dev host measured open 96.77 ms, edit 0.005 ms, 40-line viewport 0.013 ms, undo 0.002 ms, and save 63.52 ms. Initial same-host regression watchpoints are 220 ms open, 1 ms edit, 1 ms viewport, 1 ms undo, and 175 ms save for that exact fixture. These local watchpoints are not user-facing latency guarantees; validate on target hardware and real project files before adopting cross-machine budgets or making a sub-10 ms promise.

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
