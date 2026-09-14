# LORD IDE

## What This Is

LORD (**L**ayer of **O**rchestrated **R**ational **D**evelopment) is an **agent-first coding IDE** for professional developers: a standalone desktop app (Windows, macOS, Linux) where writing code, chatting with specialized agents, running a CLI agent in the terminal, connecting tools via MCP, and shipping tests all live in one product.

It is not an AI plugin bolted onto an editor. The agent runtime is the core. Developers open a project, see and edit their code, and either work themselves or hand work to agents that operate autonomously in that workspace. They can use LORD’s free/built-in agents, bring their own agents with API keys (or local models), and connect every useful external app through a large MCP hub.

LORD is positioned against Void, Zed, Cursor, Kiro, Devin, PearAI, Hermes, Antigravity, OpenHands, and Trae — aiming to sit at the **pinnacle of agentic development**: more complete agent surface than Cursor-class tools, and **faster** than other IDEs people actually use.

## Core Value

A developer opens a real project in LORD and agents complete work in that workspace — edit, test, automate, connect tools — **faster** than any competing IDE, on a native Zed-derived UI.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Native, GPU-accelerated editor UX built from **Zed source (GPUI)** so UI speed is a first-class product property, not an afterthought
- [ ] Full coding IDE: open folder, view/write/edit code, language intelligence, terminal, git-class workflow
- [ ] Agent sidebar with multiple specialized agents (Architect, Code, Test, DevOps, Research, Custom) in one session surface
- [ ] Autonomous agent work in the open workspace (read/write code, not chat-only)
- [ ] Built-in CLI agent **`claw`** (claw-code Rust harness) in LORD’s terminal
- [ ] Exceptional **agent skills** library at the backend core (not optional plugins): build, review, ship, spec, webperf, simplify, custom Markdown skills
- [ ] BYOA: user API keys and/or local models; plus LORD-provided agents for free/basic use
- [ ] Massive MCP hub: filesystem, git/forges, databases, cloud, chat, project management, browser, search, custom servers
- [ ] Testing as core: Microsoft Playwright (web test + automation) and Testcontainers for Node and .NET
- [ ] Public API registry inside the IDE (browse/search/connect, agent-aware)
- [ ] Industry-ready DX: easiest path from install → first file → first agent task
- [ ] Production launch: test thoroughly, then website for local downloads (Win/macOS/Linux standalone)

### Out of Scope

- **Electron/Void as the shipping editor kernel** — Void remains a reference for VS Code-class agent/IDE patterns and extracted source, not the speed path. Electron cannot beat Zed at raw UI speed.
- **Cloud-only / Devin-style hosted workspace as the product** — LORD is a local standalone IDE first; agents run with the developer’s machine and keys.
- **Shipping “website IDE only” as v1** — browser IDE may exist later; the product people download is the desktop app.
- **Paying per-token as the only way to use agents** — BYOA and local models are first-class; “free LORD agents” must not lock the product behind a bill.

## Context

### Product intent

Every major IDE today treats AI as a sidebar afterthought. LORD inverts that: agents, skills, MCP, CLI, and tests are the runtime; the editor is the high-speed surface those agents act through.

The user was explicit: **do not water this down**. No “demo shell first, real IDE later.” Build an IDE that is powerful **and** faster than anything available online. “Everything is clean” means the README vision is the spec, not a backlog of nice-to-haves to defer out of fear.

### Speed

“Faster than any other IDE” is **raw UI speed plus agentic loop speed**.

- **UI speed:** Use the **raw Zed codebase** (GPUI, Rust) as the editor foundation. That is the only honest path to competing with (and beating) Zed-class frame times. Void/Electron is the wrong kernel for this claim.
- **Agentic speed:** Skills, MCP, `claw`, fewer round-trips, agents that actually edit the tree — winning the time from intent to merged change.
- **Language/tooling speed:** User offered to install full language toolchains on their **core platform** (Python, Rust, Java, C++, JavaScript, TypeScript, and others) so LORD can assume real compilers/runtimes exist for maximum local speed — not a toy sandbox.

### What already exists in this workspace

This repo is a **greenfield product with large local references**, not a finished IDE.

- `lord-ide/` — current TypeScript monorepo sketch (Electron + React layout, agent-runtime packages, MCP hub stubs, Playwright/Testcontainers packages, CLI/`claw` wiring, website stub, placeholder `0.1.0` dist artifacts). Treat as **product/architecture notes and package boundaries**, not the shipping editor.
- `extracted/zed` (and `extracted/zed-ps`) — **primary editor kernel source** to learn from and build on for UI speed.
- `extracted/void` — VS Code-fork reference for extensions, agent sidebar UX, Electron IDE completeness.
- `extracted/claw-code` — Rust CLI agent harness for `claw`.
- `extracted/playwright` — web testing/automation core.
- `extracted/testcontainers-node` and `extracted/testcontainers-dotnet` — containerized Node/.NET test infra.
- `extracted/agent-skills` — skills format and library patterns to bake into the backend.
- `extracted/public-apis` — public API catalog for the in-IDE registry.
- Zips of the same sources at repo root.

### Competitive frame (user language)

Same class of agentic frameworks/products: Hermes, PearAI, Devin, Cursor, Kiro, Antigravity, OpenHands, Trae — plus Void and Zed as editor DNA. LORD’s bet is **Zed speed + Cursor/Devin-class agency + Void-complete IDE + MCP/skills/tests as core**.

### README stack (intent; kernel decision overrides Electron)

| Layer | Intent |
|---|---|
| Editor UI | Zed / GPUI (Rust) — **locked for speed** |
| Void | Reference: VS Code-class features, agent UX, extension thinking |
| CLI agent | claw-code (Rust) |
| Agent runtime / skills | First-class backend (TS or Rust as research decides) |
| MCP | `@modelcontextprotocol/sdk` + huge connector set |
| Web testing | Microsoft Playwright |
| Container testing | Testcontainers Node + .NET |
| Public APIs | In-IDE registry |
| Desktop packaging | Native Zed-style distribution for Win/macOS/Linux |
| Website | Download site (e.g. Next.js) after the app is real |

## Constraints

- **Speed**: UI must be Zed-class (GPUI). Agent loop must feel faster than Cursor-class tools. Do not “add AI” in a way that janks the editor.
- **Kernel**: Shipping editor is **Zed-derived native**, not the current Electron `lord-ide` window. Existing TS packages may survive as agent/MCP/testing/website layers if they do not cap UI speed.
- **Platform**: Standalone local apps — Windows, macOS, Linux. User is on Windows 10/11 now; all three are launch targets.
- **Agent surface**: Sidebar multi-agent chat + terminal `claw` + BYOA keys + LORD-provided agents. Skills configured at core backend.
- **MCP**: Treat as a product pillar — connect every app that is reasonably possible, not a handful of demo servers.
- **Testing**: Playwright and Testcontainers (Node + .NET) are core, not marketplace extensions.
- **Public APIs**: First-class IDE feature, agent-aware.
- **Launch path**: Build → test in-product → production quality → marketing/download website. Do not launch a site for a hollow binary.
- **License intent (README)**: Core MIT; package-level licenses as needed. Open core is part of the story.
- **Local toolchains**: User is willing to install language runtimes on the core/dev platform so language support and native tooling can be real, not mocked.
- **Honesty**: Do not claim Void/Electron will be the fastest IDE. Speed claim is backed by Zed source + agent-loop engineering.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Agent-first IDE, not AI-on-editor | User: pinnacle of agentic development; agents are the runtime | — Pending |
| Zed raw source for editor UI speed | Only path to “faster than any other IDE” on frames; user explicit | — Pending |
| Void as reference, not shipping kernel | Void/Electron cannot win raw UI speed; still the richest VS Code-class pattern library | — Pending |
| Full vision is the product, not a deferred demo | “Everything is clean, let’s build an IDE” — no watering down | — Pending |
| `claw` CLI agent in the terminal (claw-code) | Same agentic power in terminal as sidebar | — Pending |
| BYOA + LORD-provided agents | Keys/local models + free built-in path | — Pending |
| MCP hub as core | Connect every possible app for exceptional task help | — Pending |
| Playwright + Testcontainers Node/.NET as core | Industry-ready testing, not plugins | — Pending |
| Public API registry in-IDE | Research agent + codegen against real APIs | — Pending |
| Skills at backend core | Exceptional agent skills preconfigured, Markdown-authorable | — Pending |
| Desktop Win/macOS/Linux then website | Local standalone is the product; site is distribution | — Pending |
| Existing `lord-ide` TS sketch is not the editor | Keep as agent/MCP/web notes; do not ship Electron as LORD | — Pending |
| Language toolchains on core platform | User will install Python, Rust, Java, C++, JS/TS, others for max speed | — Pending |

---
*Last updated: 2026-09-14 after initialization*
