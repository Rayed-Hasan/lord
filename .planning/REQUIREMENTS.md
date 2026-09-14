# Requirements: LORD IDE

**Defined:** 2026-09-14
**Core Value:** A developer opens a real project in LORD and agents complete work in that workspace — edit, test, automate, connect tools — faster than any competing IDE, on a native Zed-derived UI.

## v1 Requirements

Requirements for the first production-quality desktop IDE. Each is user-centric, atomic, and testable.

### Editor

- [ ] **EDIT-01**: Developer can install a standalone LORD app on Windows, macOS, and Linux and open it without a browser
- [ ] **EDIT-02**: Developer can open a local folder as a workspace and see the project file tree
- [ ] **EDIT-03**: Developer can open, write, and save source files in a GPU-accelerated editor built from Zed (GPUI), with UI remaining responsive while typing in large files
- [ ] **EDIT-04**: Developer gets language intelligence (diagnostics, completions, go-to-definition) for JavaScript, TypeScript, Python, Rust, Java, and C++ when those toolchains are present on the machine
- [ ] **EDIT-05**: Developer can use an integrated terminal inside the IDE
- [ ] **EDIT-06**: Developer can perform git status, diff, commit, and branch operations from the IDE

### Agents

- [ ] **AGNT-01**: Developer can open an agent sidebar and chat with specialized agents: Architect, Code, Test, DevOps, Research, and Custom
- [ ] **AGNT-02**: Developer can switch agent types without leaving the editor
- [ ] **AGNT-03**: Code Agent can read and apply edits to files in the open workspace (not chat-only)
- [ ] **AGNT-04**: Developer can run a task autonomously (give a goal, agent works until done or blocked, with visible progress)
- [ ] **AGNT-05**: Developer can attach workspace files/folders as context for an agent turn
- [ ] **AGNT-06**: Agent skills `build`, `review`, `ship`, `spec`, `webperf`, and `simplify` are available from the agent runtime without installing an extension
- [ ] **AGNT-07**: Developer can add a custom skill as Markdown and invoke it from the agent runtime

### CLI

- [ ] **CLAW-01**: Developer can run `claw` in the LORD terminal with a natural-language prompt
- [ ] **CLAW-02**: `claw` can use Anthropic, OpenAI, Ollama, and OpenAI-compatible providers
- [ ] **CLAW-03**: `claw` can read/write the current workspace when the developer asks it to change code

### Models

- [ ] **MODL-01**: Developer can paste an API key (Anthropic, OpenAI, Google, Groq, Mistral, Cohere, or OpenAI-compatible endpoint) and use that model for sidebar agents
- [ ] **MODL-02**: Developer can connect a local Ollama model and use it with no cloud key
- [ ] **MODL-03**: Developer can use LORD-provided agents for basic tasks without creating a paid LORD account

### MCP

- [ ] **MCP-01**: Developer can browse a built-in MCP hub and connect filesystem, git, and GitHub
- [ ] **MCP-02**: Developer can connect database MCP servers (PostgreSQL, MySQL, MongoDB, Redis, SQLite)
- [ ] **MCP-03**: Developer can connect cloud MCP servers (AWS, GCP, Azure)
- [ ] **MCP-04**: Developer can connect communication MCP servers (Slack, Discord, Email)
- [ ] **MCP-05**: Developer can connect project-management MCP servers (Jira, Linear, Notion, Trello)
- [ ] **MCP-06**: Developer can connect Playwright and search MCP servers (Tavily, Brave, SerpAPI)
- [ ] **MCP-07**: Developer can add a custom MCP server via JSON config and use its tools from agents
- [ ] **MCP-08**: Connected MCP tools are available to both sidebar agents and `claw`

### Testing

- [ ] **TEST-01**: Developer can generate a Playwright test from natural language via the Test Agent
- [ ] **TEST-02**: Developer can run Playwright tests from the IDE with a visual runner and trace viewer
- [ ] **TEST-03**: Developer can record a browser flow and save it as a Playwright test
- [ ] **TEST-04**: Developer can run the same Playwright flow against Chromium, Firefox, and WebKit
- [ ] **TEST-05**: Developer can start Testcontainers-backed Node.js integration tests from the IDE and get automatic teardown
- [ ] **TEST-06**: Developer can start Testcontainers-backed .NET integration tests from the IDE and get automatic teardown

### APIs

- [ ] **APIS-01**: Developer can search and browse a public API registry (1,400+ entries) inside the IDE
- [ ] **APIS-02**: Research Agent can look up an API from the registry and generate integration code for the open workspace

### Launch

- [ ] **SHIP-01**: Maintainer can produce installers for Windows (exe), macOS (arm64 and x64 dmg), and Linux (AppImage, deb, rpm)
- [ ] **SHIP-02**: Visitor can open the LORD website and download the correct installer for their OS
- [ ] **SHIP-03**: Fresh install on a clean machine can complete: open folder → edit a file → send one agent task that modifies a file

## v2 Requirements

Deferred: still part of the product story, not required to call the first production download “an IDE.”

### Editor

- **EDIT-V2-01**: Full VS Code extension marketplace compatibility
- **EDIT-V2-02**: Browser-hosted LORD IDE with the same agent runtime
- **EDIT-V2-03**: Multiplayer / live collaboration (Zed-style)

### Agents

- **AGNT-V2-01**: Hosted LORD LLM quota with account billing
- **AGNT-V2-02**: Multi-agent orchestration (several specialists working a single goal in parallel with a lead)

### MCP

- **MCP-V2-01**: One-click catalog of 100+ additional connectors beyond v1 builtins

## Out of Scope

| Feature | Reason |
|---------|--------|
| Electron/Void as the shipping editor kernel | Cannot deliver Zed-class UI speed; Void stays a local reference tree |
| Cloud-only hosted workspace as the product | LORD is a local standalone IDE |
| Committing `extracted/` and upstream zips to git | 10k+ third-party files; local reference only; GitHub remote is `Rayed-Hasan/lord` for product + planning |
| Paying LORD as the only way to run agents | BYOA and local models are first-class |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| EDIT-01 | — | Pending |
| EDIT-02 | — | Pending |
| EDIT-03 | — | Pending |
| EDIT-04 | — | Pending |
| EDIT-05 | — | Pending |
| EDIT-06 | — | Pending |
| AGNT-01 | — | Pending |
| AGNT-02 | — | Pending |
| AGNT-03 | — | Pending |
| AGNT-04 | — | Pending |
| AGNT-05 | — | Pending |
| AGNT-06 | — | Pending |
| AGNT-07 | — | Pending |
| CLAW-01 | — | Pending |
| CLAW-02 | — | Pending |
| CLAW-03 | — | Pending |
| MODL-01 | — | Pending |
| MODL-02 | — | Pending |
| MODL-03 | — | Pending |
| MCP-01 | — | Pending |
| MCP-02 | — | Pending |
| MCP-03 | — | Pending |
| MCP-04 | — | Pending |
| MCP-05 | — | Pending |
| MCP-06 | — | Pending |
| MCP-07 | — | Pending |
| MCP-08 | — | Pending |
| TEST-01 | — | Pending |
| TEST-02 | — | Pending |
| TEST-03 | — | Pending |
| TEST-04 | — | Pending |
| TEST-05 | — | Pending |
| TEST-06 | — | Pending |
| APIS-01 | — | Pending |
| APIS-02 | — | Pending |
| SHIP-01 | — | Pending |
| SHIP-02 | — | Pending |
| SHIP-03 | — | Pending |

**Coverage:**
- v1 requirements: 38 total
- Mapped to phases: 0
- Unmapped: 38 ⚠️ (roadmap will fill)

---
*Requirements defined: 2026-09-14*
*Last updated: 2026-09-14 after initial definition*
