# 👑 LORD IDE

### Layer of Orchestrated Rational Development

**A complete, agent-native, DevOps-first development environment.** LORD’s goal is to bring high-performance code editing, autonomous agents, application and infrastructure languages, testing, security, deployment controls, and operational evidence into one extensible IDE.

> **Product direction and implementation status are both intentional parts of this README.** The roadmap describes the full production-ready product LORD is being built toward. The status notes describe what is present in this repository today; planned features are not presented as already shipped.

## The product we are building

LORD is meant to be a complete development environment for building, testing, securing, deploying, and operating software. Code and operations should be treated as one connected system: an application change can be traced to its configuration, infrastructure, checks, deployment, and runtime health.

The final product is intended to combine:

- **A high-performance native editor engine:** Rust and GPUI, with a reactive architecture, low-latency buffer management, responsive rendering, and an extensible IDE shell. The current editor is Electron + Monaco; the existing Rust utility is not yet the GPUI editor kernel.
- **An extensible developer workspace:** project navigation, terminal, Git, diagnostics, test workflows, settings, and a plugin and extension surface that can grow with teams and toolchains.
- **Agents that work across the lifecycle:** specialized coding, architecture, testing, DevOps, and research agents that can use the workspace and connected tools, with human review and clear permissions.
- **Rayed Council orchestration:** the flagship multi-agent scope is Rayed coordinating nine named specialists, each backed by user-selected hosted, BYOK, or supported local LLMs. They will share versioned run context, execute independent tasks concurrently, enforce tool grants centrally, and return reviewed evidence. The roster and routing scaffolding exist; the full LLM-backed orchestration is planned after the three foundation steps below. See [council implementation scope](lord-ide/docs/council-orchestration.md).
- **A Rust CLI engine:** a fast local command-line agent and automation engine that works alongside the IDE and can run project tasks from the terminal. The repository has a `claw` integration/build path and a separate Rust utility today; the complete production CLI workflow remains part of the product scope.
- **First-class operational languages:** application languages alongside HCL, YAML/Kubernetes, Helm, Dockerfiles, CI definitions, Bash/PowerShell, Rego, SQL, PromQL, and LogQL, with structured parsing and useful language-server support.
- **Automated testing:** browser automation, traces, test generation, and real-service integration tests with Node and .NET Testcontainers. Playwright and Testcontainers foundations exist; the complete integrated, release-validated testing experience is still being built.
- **An MCP and integration ecosystem:** discover and connect external tools, databases, services, and developer workflows through MCP and purpose-built integrations.
- **A public API and service hub:** make a broad catalog of public APIs searchable in the IDE, with examples and generated client integrations as a product capability. The repository has API registry/search foundations; broad catalog size and end-to-end agent-aware SDK generation remain to be completed and validated.
- **Bring-your-own-agent and model choice:** support hosted providers and local models through a consistent provider interface, alongside accessible built-in agent experiences. Provider adapters exist, while the final provider breadth, secure credential experience, and dependable free/local offering remain product work.
- **A larger extensibility ecosystem:** expand skills, hooks, plugins, and MCP connectors so teams can add workflows and services without changing the core IDE.
- **A reviewable DevOps lifecycle:** group app and infrastructure changes, run tests and security scans, show infrastructure plans, gate remote mutations for approval, and preserve post-deploy health evidence in a replayable run record.
- **Collaboration and synchronization:** support workspace synchronization and coordinated agent workflows as the local-first product matures.

## What is implemented today

The repository already contains substantial working foundations:

- Electron desktop shell and Next.js web IDE with Monaco, workspace/file navigation, editing, Git operations, terminal, settings, and agent UI.
- Five agent roles, provider routing, streaming sessions, workspace read/list/search tools, proposed edits with user review/apply, and MCP tool-call support for running servers.
- A separate ten-member named Rayed Council registry and workflow-routing scaffolding. It is not yet the main UI’s independently model-backed orchestration runtime.
- Stdio LSP client configuration for TypeScript/JavaScript, Python, Rust, Go, C, and C++. Server binaries are expected to be installed separately; editor wiring and workspace-root handling still need work.
- DevOps integrations for Docker, Kubernetes/Helm, CI, Terraform/OpenTofu, secrets, observability, FinOps, and security. Trivy, Checkov, and Syft wrappers are present.
- Playwright helpers and runners, Node Testcontainers factories and runner, and a .NET `dotnet test` runner with generated fixture templates.
- MCP catalog, stdio process lifecycle, tool discovery, and calls for servers that are running.
- Rust utilities for search, indexing, simple symbol extraction, line-window reads, and diffs.

These foundations do not yet amount to the complete final product. In particular, the current editor is not GPUI, integrations are not joined into a persisted deploy-to-runtime lifecycle, and clean-machine release readiness has not been established.

## Product roadmap

The milestones below describe the intended destination, not a V1 feature freeze. The complete production-ready product is the goal.

### 1. Build the native high-performance IDE foundation

- Integrate a Rust + GPUI editor kernel with a reactive architecture and low-latency buffer management.
- Build the extensible IDE shell around editor, terminal, Git, diagnostics, agents, testing, and workspace panels.
- Keep the agent runtime and workspace integrations connected to the native editor through well-defined interfaces.
- Deliver the Rust CLI engine as a dependable standalone and IDE-connected workflow.

### 2. Make application code and operations one language graph

- Add structured parsing for application code and DevOps languages, including HCL, YAML, Dockerfile, shell, Rego, SQL, and observability queries.
- Expand and wire language servers with relevant schemas and configuration.
- Link code symbols to environment variables, deployment configuration, infrastructure resources, tests, and operational signals so agents can reason across boundaries.

### 3. Turn agent actions into reviewable lifecycle runs

- Give tools typed contracts and risk classes for read, local write, and remote mutation.
- Collect grouped diffs, diagnostics, tests, scans, SBOMs, infrastructure plans, approvals, and post-deploy checks in a persistent run artifact.
- Require explicit human approval for remote changes and attach evidence before a run is considered complete.
- Add the security and supply-chain workflow around Trivy, Checkov, Syft/Grype, OSV-Scanner, Semgrep, signing/provenance, and optional runtime monitoring.

### 4. Ship complete vertical workflows and production readiness

- Make one supported stack work end to end, from code/config change through checks, plan, approval, deployment, rollback context, and health proof.
- Finish automated browser and real-infrastructure testing workflows and validate packaging, upgrades, permissions, and recovery on supported operating systems.
- Expand integrations and collaboration capabilities, including workspace synchronization, after the core workflow is dependable.

### 5. Implement the Rayed Council — flagship multi-agent orchestration

After the native editor foundation, DevOps language graph, and first complete lifecycle slice are in place, make Rayed the LLM-backed master orchestrator for the nine named specialists. Support user-selected and per-agent model/provider profiles, parallel dependency-aware tasks, shared versioned context, typed inter-agent events, controlled edit integration, enforced tool grants, provider/concurrency budgets, and Rayed’s final evidence-based review. The full specification and completion checks are in [Rayed Council Orchestration](lord-ide/docs/council-orchestration.md).

The long-term scope also includes a broad MCP connector catalog, a searchable public API hub with generated integrations, a mature skills/plugin ecosystem, and reliable hosted and local model choices. Those are product goals; catalog entries and adapters in the repository do not by themselves mean every service or workflow is production-ready.

## Architecture

```mermaid
graph TD
    subgraph Surface[IDE and CLI surfaces]
        GPUI[Rust + GPUI editor, planned]
        SHELL[Extensible IDE shell]
        CLI[Rust CLI engine]
    end
    subgraph Runtime[Shared development runtime]
        AGENT[Agent orchestration and providers]
        GRAPH[Code-to-runtime graph, planned]
        TOOLS[Typed workspace and DevOps tools]
        RUN[Reviewable lifecycle run, planned]
    end
    subgraph Evidence[Checks and operational evidence]
        TEST[Playwright and Testcontainers]
        SCAN[Security and supply-chain checks]
        INFRA[Infrastructure plans and deployment]
        HEALTH[Post-deploy health signals]
    end
    SHELL --> AGENT
    GPUI --> SHELL
    CLI --> AGENT
    AGENT --> TOOLS
    TOOLS --> GRAPH
    GRAPH --> RUN
    RUN --> TEST
    RUN --> SCAN
    RUN --> INFRA
    INFRA --> HEALTH
    HEALTH --> RUN
```

This diagram describes the intended architecture. The current repository has Electron + Monaco, TypeScript agent and integration packages, and Rust utilities; the GPUI kernel, full graph, and lifecycle run are roadmap work.

## Repository layout

| Path | Purpose |
|---|---|
| `lord-ide/apps/desktop` | Electron desktop main process and preload bridge |
| `lord-ide/apps/web` | IDE renderer and local workspace API routes |
| `lord-ide/apps/website` | Product website |
| `lord-ide/packages/agent-runtime` | Agent sessions, provider routing, workspace tools, and tool loop |
| `lord-ide/packages/core` | Shared types, security guards, LSP client, apply helpers, and Rust bridge |
| `lord-ide/packages/devops` | Infrastructure, CI/CD, security, secrets, and observability integrations |
| `lord-ide/packages/mcp-hub` | MCP catalog, server lifecycle, and tool transport |
| `lord-ide/packages/testing` | Playwright and Testcontainers support |
| `lord-ide/native/lord-zed-core` | Rust search, indexing, symbol, rope-slice, and diff utilities |
| `.planning` | Project direction and code-reviewed implementation status |

## Development setup

Requirements: Node.js 20+, pnpm 9+, and Git. Rust is needed for Rust components; Docker is needed for Testcontainers runs. Language servers are separate local tools.

```bash
cd lord-ide
pnpm install
pnpm build:packages
pnpm dev:web
```

The web IDE runs at `http://localhost:3000`. Start the desktop shell in another terminal with `pnpm dev:desktop`. The website runs at `http://localhost:3001` with `pnpm dev:website`.

Useful commands include `pnpm build:web`, `pnpm build:desktop`, `pnpm test`, `pnpm test:e2e`, and `pnpm test:integration`. The desktop package build does not stage a renderer; see [release notes](lord-ide/docs/releasing.md). The integration test script currently points at a different directory from the tracked integration test; see [testing notes](lord-ide/docs/testing.md).

## Project documents

- [Implementation status](.planning/PROJECT.md)
- [Requirements status](.planning/REQUIREMENTS.md)
- [Industry readiness roadmap](.planning/INDUSTRY-READINESS.md)
- [Architecture](lord-ide/docs/architecture.md)
- [Agent runtime](lord-ide/docs/agents.md)
- [Testing](lord-ide/docs/testing.md)
- [Release process](lord-ide/docs/releasing.md)

