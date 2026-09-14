# LORD IDE

> **L**ayer of **O**rchestrated **R**ational **D**evelopment

The agent-first coding IDE built for the next generation of software development. LORD combines the best of modern IDEs (Void, Zed) with a deeply integrated agent runtime, a massive MCP ecosystem, autonomous CLI tools, enterprise-grade testing infrastructure, and a free-to-use AI layer — all in one installable desktop application.

---

## Why LORD?

Every major IDE today bolts AI on top as an afterthought. LORD is built **agents-first** from the ground up. The agent is not a sidebar plugin — it is the core runtime that drives the entire IDE.

| Feature | Cursor | Kiro | Devin | Void | LORD |
|---|---|---|---|---|---|
| Agent-first architecture | ✗ | Partial | ✓ | Partial | ✓ |
| Built-in CLI agent | ✗ | ✗ | ✓ | ✗ | ✓ |
| BYOA (Bring Your Own Agent) | Partial | ✗ | ✗ | ✗ | ✓ |
| Free built-in AI | ✗ | ✗ | ✗ | ✗ | ✓ |
| MCP hub (100+ connectors) | ✗ | Partial | ✗ | ✗ | ✓ |
| Playwright web automation | Plugin | ✗ | ✗ | ✗ | ✓ Core |
| Testcontainers (Node+.NET) | ✗ | ✗ | ✗ | ✗ | ✓ Core |
| Public API registry | ✗ | ✗ | ✗ | ✗ | ✓ Core |
| Desktop app (Win/Mac/Linux) | ✓ | ✗ | ✗ | ✓ | ✓ |
| Open source core | ✗ | ✗ | ✗ | ✓ | ✓ |

---

## Core Features

### 🤖 Agent Sidebar
Talk to specialized agents directly from the editor. Switch between agent types without leaving the IDE:
- **Architect Agent** — system design, planning, scaffolding
- **Code Agent** — write, refactor, explain, fix code
- **Test Agent** — generate tests, run Playwright flows, spin containers
- **DevOps Agent** — CI/CD, Docker, infra-as-code
- **Research Agent** — live web search, public API lookup, docs retrieval
- **Custom Agents** — bring your own via API key or local model

### 💻 LORD Terminal with `claw` CLI Agent
Every terminal in LORD ships with the `claw` CLI agent (powered by the claw-code Rust harness). Type natural language directly in the terminal alongside shell commands. `claw` supports Anthropic, OpenAI, Ollama (local), and any OpenAI-compatible provider.

```bash
$ claw "write a bash script that backs up ~/projects to S3"
$ claw "find the memory leak in this Go service"
$ claw prompt "refactor the auth module to use JWT refresh tokens"
```

### 🔌 Massive MCP Hub
LORD ships with a pre-configured MCP (Model Context Protocol) hub connecting agents to:
- File system, Git, GitHub/GitLab/Bitbucket
- Databases (PostgreSQL, MySQL, MongoDB, Redis, SQLite)
- Cloud providers (AWS, GCP, Azure)
- Communication (Slack, Discord, Email)
- Project management (Jira, Linear, Notion, Trello)
- Browser automation (Playwright)
- Search (Tavily, Brave, SerpAPI)
- Custom MCP servers via JSON config

### 🧪 Testing Infrastructure
LORD has first-class testing built in — not as an extension, but as a core runtime:

**Playwright (Web Testing & Automation)**
- Visual test runner with trace viewer
- Record-and-playback for browser flows
- Agent-assisted test generation from natural language
- Cross-browser: Chromium, Firefox, WebKit

**Testcontainers (Node.js + .NET)**
- Spin up real Docker containers for integration tests
- Node.js and .NET modules pre-configured
- Automatic teardown, no manual cleanup

### 🌐 Public API Registry
Browse, search, and connect to 1,400+ public APIs directly from the IDE. The Research Agent knows about every API in the registry and can generate integration code on demand.

### 🧠 Agent Skills System
LORD ships with a library of pre-built agent skills (like macros, but AI-powered):
- `build` — compile and fix errors in one shot
- `review` — full code review with structured output
- `ship` — commit, test, PR in one command
- `spec` — generate specs from natural language requirements
- `webperf` — audit web performance and suggest fixes
- `simplify` — reduce code complexity
- Write your own skills in Markdown

### 🔑 BYOA — Bring Your Own Agent
Use any AI model or agent you already have:
- Paste in an API key (Anthropic, OpenAI, Google, Groq, Mistral, Cohere)
- Connect a local model via Ollama
- Configure any OpenAI-compatible endpoint
- Or use LORD's **free built-in agents**, no account required for basic use

---

## Tech Stack

| Layer | Technology |
|---|---|
| IDE Shell | Void IDE (VS Code fork, Electron 34 + TypeScript) |
| GPU-accelerated UI inspiration | Zed (GPUI patterns) |
| CLI Agent | claw-code (Rust) |
| Agent Runtime | TypeScript, Node.js |
| MCP Layer | `@modelcontextprotocol/sdk` |
| Web Testing | Microsoft Playwright |
| Container Testing | Testcontainers (Node + .NET) |
| UI Components | React 19, Tailwind CSS, Lucide |
| Build System | Turbo + Gulp + Webpack |
| Desktop Packaging | Electron Builder |
| Website | Next.js 15 |

---

## Repository Structure

```
lord-ide/
├── apps/
│   ├── desktop/          # Electron desktop app (Void-based IDE shell)
│   ├── web/              # Web-based IDE (browser)
│   └── website/          # lordide.dev marketing & download site (Next.js)
│
├── packages/
│   ├── core/             # Shared types, utilities, constants
│   ├── agent-runtime/    # Agent sidebar, agent types, BYOA, skills
│   ├── mcp-hub/          # MCP server registry and connectors
│   ├── cli/              # `lord` CLI, `claw` terminal agent integration
│   ├── testing/          # Playwright + Testcontainers infrastructure
│   ├── ui/               # Shared React component library + themes
│   ├── public-apis/      # Public API registry browser
│   └── extensions/       # Built-in agent skills and hooks
│
├── docs/                 # Full documentation
├── scripts/              # Build, release, packaging scripts
└── .github/              # CI/CD workflows
```

---

## Getting Started (Development)

### Prerequisites
- Node.js 20+
- pnpm 9+
- Rust (for `claw` CLI agent)
- Docker (for Testcontainers)
- Git

### Install & Run

```bash
# Clone the repo
git clone https://github.com/lordide/lord-ide.git
cd lord-ide

# Install all dependencies
pnpm install

# Build all packages
pnpm build

# Run the desktop IDE
pnpm dev:desktop

# Run the web IDE
pnpm dev:web

# Run the website
pnpm dev:website

# Build the claw CLI agent (Rust)
pnpm build:claw
```

### Running Tests

```bash
# Unit tests
pnpm test

# Playwright e2e tests
pnpm test:e2e

# Testcontainers integration tests
pnpm test:integration
```

---

## Download LORD IDE

Visit **[lordide.dev](https://lordide.dev)** to download the latest release:

| Platform | Download |
|---|---|
| Windows 10/11 (x64) | `LORD-IDE-Setup-x64.exe` |
| macOS (Apple Silicon) | `LORD-IDE-arm64.dmg` |
| macOS (Intel) | `LORD-IDE-x64.dmg` |
| Linux (AppImage) | `LORD-IDE-x86_64.AppImage` |
| Linux (deb) | `LORD-IDE-amd64.deb` |
| Linux (rpm) | `LORD-IDE-x86_64.rpm` |

---

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). We welcome contributions to the agent skills library, MCP connectors, UI components, and documentation.

---

## License

LORD IDE core is MIT licensed. Individual packages may carry their own licenses — see each `package.json`.

---

## Acknowledgements

LORD is built on the shoulders of:
- [Void IDE](https://github.com/voideditor/void) — VS Code fork shell
- [Zed](https://github.com/zed-industries/zed) — GPU-accelerated editor architecture patterns
- [claw-code](https://github.com/ultraworkers/claw-code) — Rust CLI agent harness
- [Microsoft Playwright](https://github.com/microsoft/playwright) — Web testing and automation
- [Testcontainers](https://testcontainers.com/) — Container-based integration testing
- [public-apis](https://github.com/public-apis/public-apis) — Public API registry
- [Model Context Protocol](https://modelcontextprotocol.io/) — Agent-to-tool connectivity standard
