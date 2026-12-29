# LORD IDE — Project Status

**Status snapshot:** 2026-12-28. This file describes code paths currently present; it does not claim that builds, tests, or installers were run during this review.

## Product goal

LORD is intended to be a local DevOps-first IDE. Developers should be able to change application code and operations configuration, run relevant checks and infrastructure previews, approve risky remote actions, and inspect evidence that the deployed system is healthy.

## Implemented code paths

- Electron desktop main/preload plus a Next.js/React IDE renderer using Monaco.
- Workspace open/read/write/list, search, Git status/diff/stage/unstage/commit, and terminal routes.
- Provider-backed streaming agent sessions for Architect, Code, Test, DevOps, and Research roles.
- Workspace context file reads, list/search tools, proposed file edits, and user-initiated apply.
- MCP catalog and stdio process management, tool discovery, and tool-call dispatch for running servers.
- Unified language contribution registry (`@lord/core` `language-intelligence`) covering application and operational languages: TypeScript/JavaScript, Python, Rust, Go, C/C++, Terraform/HCL (terraform-ls), YAML (schema selection for Compose/Kubernetes/Helm/CI), Dockerfile, Bash/PowerShell, Rego (Regal), SQL, PromQL, and LogQL. Includes file-type IDs, TextMate scope hooks, optional Tree-sitter grammar references, schema-selection rules, task profiles, and DAP adapter slots.
- Stdio LSP client driven by language contributions, plus a `ToolProcessManager` for LSP/DAP process lifecycle: per-workspace-root pooling, restart budgets, cancellation, and workspace-scoped isolation.
- Evidence-backed DevOps graph (`devops-graph`) built from explicit extraction only: code reads of environment variables, Compose env writes, Terraform outputs, SQL table references, PromQL/LogQL metric references. Every edge stores source location and confidence; inferred links are labeled, never invented.
- DevOps integrations including Docker, Kubernetes/Helm, CI systems, Terraform/OpenTofu, secrets, observability, FinOps, Trivy, Checkov, and Syft.
- Playwright utilities, Node Testcontainers factories/runner, .NET `dotnet test` execution and fixture generation.
- Rust CLI utility for search, index, heuristic symbol extraction, line-window reads, and diffs.

## Known implementation gaps

1. **Language graph:** partially addressed. A unified contribution format, DevOps language servers/grammars, and an explicit-evidence DevOps graph now exist, but there is still no Tree-sitter parsing layer and no ML-assisted file classification feeding the graph.
2. **Agent operations:** workspace/MCP tools exist, but DevOps and test actions are not yet exposed through a single typed, risk-tiered agent tool contract.
3. **Lifecycle artifact:** no persisted record currently unifies user input, tool calls, grouped diffs, scan/SBOM output, infrastructure plans, approvals, provenance, and post-deploy signals.
4. **Safety and evidence:** root/command guards cover important cases but are not a complete sandbox or permission engine. Deployment approval and runtime proof are not implemented as a unified workflow.
5. **Language editor wiring:** resolved for the web renderer. The editor now sends the selected workspace root, wires diagnostics plus LSP hover/completion/definition providers, and registers Monarch grammars for HCL, Dockerfile, Rego, PromQL, LogQL, PowerShell, and SQL. YAML schema association and DAP debug sessions are not yet wired into the UI.
6. **Security tool breadth:** Trivy/Checkov/Syft wrappers exist. Grype, OSV-Scanner, Semgrep, Cosign, Falco, and Tetragon are not integrated.
7. **Validation/release:** the `@lord/testing` integration script path disagrees with the tracked integration test directory. Cross-platform clean-machine acceptance is not established by the presence of release scripts.
8. **Named council orchestration:** the ten-member Rayed Council registry and routing scaffolding exist, but the main UI/runtime still uses five legacy roles. Per-agent LLM selection, parallel council execution, shared versioned context, and enforced tool grants are not yet integrated.

## Next major steps

### 1. DevOps-aware language layer (in progress)

The unified contribution format, operational language servers/grammars, and the explicit-evidence code→config→infrastructure graph are implemented. Remaining work: Tree-sitter parsing where grammars exist, YAML schema association and override UI, DAP debug wiring, ML-based file-type *suggestions* (labeled, non-authoritative), and end-to-end validation on a representative service workspace. Live LSP handshake/diagnostic validation now passes for all 13 configured servers via `scripts/validate-lsp.mjs`.

### 2. Reviewable lifecycle runs

Define typed tool contracts and risk classes (`read`, `local-write`, `remote-mutate`). Persist a run artifact containing inputs, tool calls, diffs, diagnostics, scan/SBOM outputs, plans, approvals, artifact identities, and post-deploy checks. Require explicit approval for remote mutation and evidence before completion.

### 3. One complete vertical slice

Choose one stack (for example, a containerized API plus Compose or staging Kubernetes + Terraform + Prometheus). Make code/config changes, checks, plan/diff, approval, deploy, rollback context, and health proof work end to end. Harden the local API and release workflow before adding broad integration count.

### 4. Flagship multi-agent feature: Rayed Council orchestration

After the three foundation steps, implement Rayed as the LLM-backed orchestrator for the nine named specialists. Users choose the provider/model globally, per agent, or by routing policy. Rayed plans a dependency-aware task graph; the scheduler runs independent tasks concurrently; all members access a versioned shared run context and typed event/artifact store; a central broker enforces grants and risk tiers; and Rayed integrates results with required test/security review and lifecycle evidence. The complete roles, model policy, context strategy, concurrency, safety, ML scope, and acceptance criteria are documented in [council-orchestration.md](../lord-ide/docs/council-orchestration.md).

## Product constraints

- Desktop and local workspace access are the primary product path.
- Provider choice should remain flexible; the offline `lord-free` mirror must not be described as a local generative model.
- Keep human review for file proposals and explicit approval for remote mutations.
- Electron + Next.js + Monaco is the single product UI (same architecture as VS Code/Cursor/Windsurf/Trae). The Rust `lord-zed-core` engine remains the shared performance layer; the GPUI native editor window is experimental, dev/flag-gated (`LORD_ENABLE_NATIVE_EDITOR=1`), and not a product surface.
- Keep the extensible IDE shell, Rust CLI engine, automated browser testing, public API hub, broad MCP ecosystem, and workspace synchronization in the long-term product scope, with implementation status labeled accurately.
- Treat catalogs and adapter classes as integration capability, not proof of a validated workflow.
- Treat the Rayed Council as a flagship future capability; a named registry or routing helper is not a completed multi-agent orchestration system.

## Supporting documents

- [Industry readiness roadmap: nine challenges and V1/V2/V3 gates](./INDUSTRY-READINESS.md)
- [Requirement status](./REQUIREMENTS.md)
- [Root README](../README.md)
- [Architecture](../lord-ide/docs/architecture.md)
- [Rayed Council implementation scope](../lord-ide/docs/council-orchestration.md)
- [Master handoff](../LORD_IDE_MASTER_AGENT_HANDOFF.md)
