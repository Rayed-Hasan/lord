# Changelog

All notable changes to LORD IDE are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [Unreleased]

### Documentation
- Rebased project, architecture, agent, MCP, testing, release, CLI, and planning docs on the current implementation, including workspace-agent tools, security boundaries, supported LSPs, and remaining lifecycle and packaging gaps.
- Added the Rayed Council orchestration scope: ten-member roster, user-selected LLM routing, parallel task execution, shared context, tool-grant enforcement, safety, ML support, and acceptance criteria.
- Added the nine-area industry-readiness roadmap with staged V1/V2/V3 scope, quality floors, MAU caveats, capacity measures, and release gates.

## [0.1.0] — 2025-09-14

### Added

**Core**
- `@lord/core` — shared types, constants, event bus, config manager, utilities
- `LordEventBus` — typed publish/subscribe for cross-package communication
- `LordConfigManager` — persistent config at `~/.lord-ide/config.json`

**Agent Runtime**
- 5 built-in agents: Code, Architect, Test, DevOps, Research — each with tuned system prompts
- Provider adapters: Anthropic (Claude), OpenAI (GPT), Groq, Ollama (local), LORD Free (no key)
- `AgentSessionManager` — multiple concurrent sessions per workspace
- `AgentSidebarController` — streaming, state management, error handling
- BYOA (Bring Your Own Agent) — register any provider with validation
- 8 built-in skills: `/build`, `/review`, `/ship`, `/spec`, `/simplify`, `/security`, `/document`, `/webperf`
- User and workspace-level custom skills

**MCP Hub**
- 17 pre-configured MCP servers across 7 categories
- Default-enabled servers: Filesystem, Git, Memory, Fetch, Sequential Thinking, Playwright
- `MCPConnectionPool` — StdioClientTransport lifecycle management
- `MCPHubManager` — high-level add/remove/toggle/callTool API
- One-click connect for auth-required servers (GitHub, Postgres, Slack, etc.)

**CLI**
- `lord` CLI with commands: `claw`, `doctor`, `status`, `agent`, `mcp`, `project`
- `ClawAgent` — Rust binary wrapper with Node.js fallback
- `lord project init` — initializes `.lord/config.json` and `.lord/skills/` in any project

**Testing**
- Playwright: `LordTest` fixtures, `LordPageObject` base class, `LordTestReporter`, agent test generation
- Testcontainers Node.js: Postgres, Redis, MongoDB, MySQL, Generic container factories
- Testcontainers .NET: xUnit/NUnit/MSTest class generators
- Pre-built stack presets: `web-app`, `microservices`, `api-only`, `ecommerce`
- `LordTestRunner` — unified runner for Playwright + Vitest + Jest + Mocha

**IDE Shell**
- Web IDE (Next.js 15): IDEShell, ActivityBar, Sidebar, EditorArea (Monaco), AgentSidebar, Terminal, StatusBar
- Desktop app (Electron 34): main process, preload bridge, application menu, auto-updater
- AgentSidebar React UI: streaming, session tabs, agent switching, skills panel, copy responses

**Public APIs**
- Live registry fetch from publicapis.org (1,400+ APIs)
- Search, filter, sort utilities
- Code snippet generator (TypeScript, JavaScript, Python)
- 8 featured APIs for the welcome screen

**Extensions**
- 8 built-in skill JSON files
- 4 built-in hooks: lint-on-save, run-tests-on-save, pre-commit security, session context
- Shared UI component library: Button, Badge, Input, Card, Spinner, Tooltip + design tokens

**Website**
- Full marketing site (lordide.dev): Hero, Features, Agent Showcase, MCP Section, Testing, Comparison Table, Download, Footer
- Download section for Windows/macOS/Linux + package manager install commands

**CI/CD**
- GitHub Actions: CI (lint, build, test, e2e, integration), Release (Windows/macOS/Linux builds + website deploy)
- PR checks: bundle size, security audit, changeset verification
- Issue templates: bug report, feature request

[0.1.0]: https://github.com/lordide/lord-ide/releases/tag/v0.1.0
