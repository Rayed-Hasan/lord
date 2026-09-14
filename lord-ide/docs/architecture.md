# LORD IDE — Architecture

> **L**ayer of **O**rchestrated **R**ational **D**evelopment

This document describes the technical architecture of LORD IDE: how the layers fit together, where each concern lives, and how data flows between the agent runtime, MCP hub, testing layer, and IDE shell.

---

## High-Level Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         LORD IDE Shell                          │
│  ┌──────────┐  ┌─────────────────┐  ┌────────┐  ┌──────────┐  │
│  │ Activity │  │  Editor (Monaco) │  │Terminal│  │  Agent   │  │
│  │   Bar    │  │                 │  │ (claw) │  │ Sidebar  │  │
│  └──────────┘  └─────────────────┘  └────────┘  └──────────┘  │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                    @lord/core                            │   │
│  │    Types · Constants · EventBus · Config · Utils         │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │ @lord/agent- │  │ @lord/mcp-   │  │   @lord/testing      │  │
│  │   runtime    │  │    hub       │  │ Playwright+Containers │  │
│  └──────────────┘  └──────────────┘  └──────────────────────┘  │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │  @lord/cli   │  │ @lord/public │  │    @lord/extensions  │  │
│  │  (lord+claw) │  │    -apis     │  │   Skills + Hooks      │  │
│  └──────────────┘  └──────────────┘  └──────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘

  ┌───────────────────┐    ┌───────────────────────────────────┐
  │  apps/desktop      │    │  apps/web  ·  apps/website        │
  │  (Electron shell)  │    │  (Next.js IDE · Next.js site)     │
  └───────────────────┘    └───────────────────────────────────┘
```

---

## Layer-by-Layer Breakdown

### `@lord/core` — Foundation

The single source of truth for shared types, constants, utilities, and the event bus. Every other package depends on `@lord/core` and nothing else.

Key exports:
- **Types** — `AgentType`, `ProviderConfig`, `MCPServerConfig`, `AgentSkill`, `TestRunResult`, etc.
- **Constants** — `EVENTS`, `DEFAULT_MODELS`, `BUILTIN_MCP_SERVERS`, `LORD_VERSION`
- **`LordEventBus`** — typed publish/subscribe bus used for cross-package communication
- **`LordConfigManager`** — reads/writes `~/.lord-ide/config.json`
- **Utils** — `generateId`, `retry`, `safeJsonParse`, `formatBytes`, etc.

### `@lord/agent-runtime` — Agent Engine

The brain of LORD IDE. Manages all AI interactions.

```
agent-runtime/
├── providers/       # LLM provider adapters (Anthropic, OpenAI, Groq, Ollama, LordFree)
├── agents/          # Agent classes with system prompts (Code, Architect, Test, DevOps, Research)
├── sidebar/         # AgentSessionManager + AgentSidebarController
├── byoa/            # Bring Your Own Agent — provider registration + validation
└── skills/          # Skills engine — builtin + user + workspace skills
```

**Data flow for a user message:**
```
User types in AgentSidebar
  → AgentSidebarController.sendMessage()
  → AgentSessionManager.getAgent(sessionId)
  → BaseAgent.chat()
  → Provider.streamChat()  (streams tokens back)
  → Tokens arrive via onChunk callback
  → UI updates in real time
  → Final response stored in session.messages
  → EventBus emits AGENT_MESSAGE event
```

**Provider abstraction** — all providers implement `LLMProvider`:
```typescript
interface LLMProvider {
  streamChat(messages, systemPrompt, onChunk): Promise<void>
}
```
Adding a new provider is one class + registration in `createProvider()`.

### `@lord/mcp-hub` — MCP Server Manager

Manages the lifecycle of all MCP server processes.

```
mcp-hub/
├── registry/        # Static catalogue of 17+ servers with metadata
├── servers/         # Default enabled servers (always-on set)
├── connection-pool  # StdioClientTransport lifecycle per server
└── hub-manager      # High-level API: init, add, remove, toggle, callTool
```

**Server lifecycle:**
```
MCPHubManager.initialize()
  → Merges user config with builtin defaults
  → MCPConnectionPool.connectAll(configs)
    → StdioClientTransport spawns server process
    → Client.connect() → listTools() fetches available tools
    → ConnectionState updated to 'connected'
    → EventBus emits MCP_SERVER_CONNECT
```

**Tool invocation:**
```
Agent needs a tool (e.g. read_file)
  → MCPHubManager.callTool('lord-filesystem', 'read_file', { path })
  → MCPConnectionPool.callTool()
  → MCP Client.callTool()
  → Server process executes, returns result
  → EventBus emits MCP_TOOL_CALL + MCP_TOOL_RESULT
```

### `@lord/testing` — Testing Infrastructure

Two completely independent subsystems:

**Playwright layer:**
```
testing/playwright/
├── lord-test.ts      # Extended test fixtures (auto-screenshot, network idle helpers)
├── page-object.ts    # LordPageObject base class for maintainable tests
├── reporters.ts      # LordTestReporter → outputs lord-report.json for IDE panel
└── agent-test-gen.ts # Prompt templates for agent-generated tests
```

**Testcontainers layer:**
```
testing/testcontainers/
├── node/             # Postgres, Redis, MongoDB, MySQL, Generic factories
├── dotnet/           # C# test class code generators for xUnit/NUnit/MSTest
└── presets.ts        # Named stacks (web-app, microservices, api-only, ecommerce)
```

**Test runner:**
```
testing/runner/       # LordTestRunner — unified runner for Playwright + Vitest + Jest + Mocha
```

### `@lord/cli` — Command Line Interface

Two concerns:

1. **`lord` CLI** (`commander`-based) — workspace management, agent invocation, status checks
2. **`ClawAgent`** — wrapper around the `claw` Rust binary. Falls back to a Node.js agent if the binary isn't installed.

```
claw binary detection order:
  1. PATH lookup via `which`
  2. ~/.cargo/bin/claw[.exe]
  3. ./claw-bin/claw[.exe]
  4. Node.js fallback
```

### `@lord/public-apis` — API Registry

Thin layer over the `publicapis.org` REST API with:
- Live category/entry fetching
- Local `filterAPIs` + `sortByRelevance` utilities
- Code snippet generator (TypeScript, JavaScript, Python)
- `FEATURED_APIS` curated list for the welcome screen

### `@lord/extensions` — Skills & Hooks

- `skills/*.json` — 8 built-in skill definitions (JSON, not code — editable by users)
- `hooks/*.json` — 4 built-in hooks (lint-on-save, tests-on-save, pre-commit security, session context)

User and workspace-level skills/hooks are loaded from:
- `~/.lord-ide/skills/` — user global
- `.lord/skills/` — workspace local

### `@lord/ui` — Component Library

Shared React components with the LORD design system:
- Components: `Button`, `Badge`, `Input`, `Card`, `Spinner`, `Tooltip`
- Tokens: `lordTheme` object + `lordCSSVars` CSS custom properties string

---

## Apps

### `apps/desktop` — Electron Application

```
main.ts        # Electron main process: window creation, menu, auto-updater
preload.ts     # Secure contextBridge: exposes lordAPI to renderer
renderer/      # The web app (apps/web) built and loaded into Electron
```

The desktop app **reuses apps/web** as its renderer — no duplicate UI code.

Electron build output goes to `apps/desktop/release/` in platform-specific formats (exe/dmg/AppImage/deb/rpm).

### `apps/web` — Browser IDE

Next.js 15 app. The full IDE UI:
```
IDEShell
  ├── ActivityBar       # Left icon strip (Explorer, Search, Git, Extensions, Agent toggle)
  ├── Sidebar           # File explorer / search / git panels
  ├── EditorArea        # Monaco Editor with tab bar
  ├── AgentSidebar      # Full agent chat UI (sessions, streaming, skills)
  ├── Terminal          # Integrated terminal with claw agent
  └── StatusBar         # Bottom strip (branch, agent status, terminal toggle)
```

### `apps/website` — Marketing Site

Next.js 15 site deployed to `lordide.dev`:
- Navbar with mobile menu
- Hero with IDE preview mockup
- Features grid (8 features)
- Agent showcase (5 agents with examples)
- MCP section with server grid
- Testing section (Playwright + Testcontainers)
- Comparison table vs Cursor/Kiro/Void/Devin
- Download section (Windows/macOS/Linux + package managers)
- Footer with links

---

## Event Bus

All cross-package communication goes through `lordBus` from `@lord/core`:

| Event | Emitter | Consumers |
|---|---|---|
| `lord:agent:message` | AgentSidebarController | IDE shell, logger |
| `lord:agent:session:start/end` | AgentSidebarController | IDE shell |
| `lord:mcp:tool:call` | MCPConnectionPool | IDE shell (tool call panel) |
| `lord:mcp:tool:result` | MCPConnectionPool | IDE shell |
| `lord:mcp:server:connect/disconnect` | MCPConnectionPool | Status bar, MCP panel |
| `lord:test:run:start/end` | LordTestRunner | Test Runner panel |
| `lord:file:edit` | IDE shell | Agent context injection |
| `lord:config:change` | LordConfigManager | All packages |

---

## Configuration

LORD stores user config at `~/.lord-ide/config.json`. Structure:

```typescript
interface LordConfig {
  defaultProvider: AIProvider;
  providers: ProviderConfig[];    // API keys, models
  mcpServers: MCPServerConfig[];  // Custom/disabled servers
  theme: 'dark' | 'light' | 'system';
  telemetryEnabled: boolean;
  autoUpdateEnabled: boolean;
}
```

Workspace-level config lives at `.lord/config.json` in the project root.

---

## Build System

Turbo monorepo with pnpm workspaces:

```
pnpm build          # Builds all packages and apps in topological order
pnpm dev:desktop    # Runs Electron dev mode
pnpm dev:web        # Runs Next.js IDE on :3000
pnpm dev:website    # Runs Next.js website on :4000
pnpm test           # Unit tests (all packages)
pnpm test:e2e       # Playwright tests (apps/web)
pnpm test:integration  # Testcontainers tests
pnpm build:claw     # Builds the Rust claw binary
pnpm release:win    # Packages desktop for Windows
pnpm release:mac    # Packages desktop for macOS
pnpm release:linux  # Packages desktop for Linux
```

Turbo cache is remote-capable via `TURBO_TOKEN` + `TURBO_TEAM` env vars.

---

## Security Model

- **No telemetry by default** — `telemetryEnabled: false` in default config
- **API keys stored locally** — `~/.lord-ide/config.json`, never transmitted except to the provider's own API
- **contextIsolation: true** — Electron renderer has no direct Node.js access
- **Preload bridge** — only explicitly exposed functions cross the renderer/main boundary
- **MCP servers run as child processes** — isolated from the IDE process
- **No network calls on startup** — only on user-initiated agent sessions
