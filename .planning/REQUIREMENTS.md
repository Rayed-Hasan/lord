# LORD IDE — Code-Backed Requirement Status

**Reviewed:** 2026-12-28. “Implemented” means a code path is present. It does not mean the workflow was executed or accepted on a clean install.

| Area | Status from code | Evidence and remaining work |
|---|---|---|
| Desktop IDE shell | Implemented, needs release validation | Electron main/preload and shared web renderer exist; clean-machine platform acceptance is not established. |
| Workspace files | Implemented, needs boundary/UI validation | File list/read/write and root/path guards exist; browser-only folder selection does not add its path to the allowlist. |
| Monaco editor | Implemented | Tabs, edit/save, and built-in JS/TS validation. No native GPUI renderer. |
| Git and terminal | Implemented, needs hardening | Git status/diff/stage/unstage/commit and terminal routes exist; pattern blocking is not a general sandbox. |
| Language intelligence | Partial | Generic stdio LSP setup for JS/TS, Python, Rust, Go, C/C++; editor currently uses diagnostics only and omits selected root from LSP requests. |
| Agent roles and streaming | Implemented | Five prompt roles, sessions, SSE route, provider adapters. UI session state is not persisted across restarts. |
| Agent workspace loop | Implemented, needs broader workflow validation | File context, read/list/search, proposed edits, and apply UI exist. DevOps/test dispatchers are not fully exposed as typed agent tools. |
| Named Rayed Council | Partial scaffolding | Ten named members, persona prompts, declared tool grants, legacy-role mappings, and workflow routing exist. Full per-agent LLM routing, parallel execution, versioned shared context, and enforced grants are not integrated into the main UI/runtime. See [council scope](../lord-ide/docs/council-orchestration.md). |
| MCP | Partial | Catalog, child-process lifecycle, discovery, and calls exist. Servers are not all auto-started; connected tool argument schemas are not held in the runtime type. |
| Provider BYOA | Implemented, provider behavior needs validation | Hosted/local adapters exist. `lord-free` offline fallback is deterministic explanatory text, not a local LLM. |
| Skills | Implemented, scope varies | Bundled Markdown skills and shortcut JSON load in the runtime. Workspace custom skills have helper code but are not automatically wired into the web runtime path. |
| DevOps integrations | Partial | Multiple command-backed adapters and UI actions exist. Adapters are not yet a single lifecycle-run workflow with consistent approvals/evidence. |
| Security scanning | Partial | Trivy, Checkov, Syft wrappers exist. Grype, OSV-Scanner, Semgrep, Cosign, Falco, and Tetragon are absent. |
| Playwright | Partial | Helpers, runner, UI route, and IDE shell E2E specs exist; coverage and cross-platform execution remain to validate. |
| Node Testcontainers | Partial | Factories and runner exist; Docker availability and representative service tests need validation. |
| .NET Testcontainers | Partial | `dotnet test` execution exists; generated fixture templates still contain placeholder assertions. |
| Public API registry | Partial | Local registry/search/snippet package, web route, runtime search method, and `lord apis` command exist. Research-agent automatic registry lookup and the full intended catalog/agent-aware integration remain. |
| Cross-language DevOps graph | Not implemented | No Tree-sitter layer or links across app code, environment config, infrastructure, policy, and telemetry. |
| Lifecycle run artifact | Not implemented | No persistent four-stage record for change, checks/plans, approved deploy, and post-deploy proof. |
| Native GPUI editor | Not implemented | `lord-zed-core` provides utilities, not a Zed/GPUI UI kernel. |
| Production release acceptance | Not established | Scripts/config exist; clean-machine install/upgrade and acceptance evidence are still required. |

The full quality roadmap for all nine industry-readiness challenge areas and the V1/V2/V3 release gates is in [INDUSTRY-READINESS.md](./INDUSTRY-READINESS.md). This matrix reports current code status; that roadmap defines future acceptance criteria.

## Priority sequence

1. DevOps language support and evidence-backed code/config/runtime relationships.
2. Typed, risk-tiered agent tools plus a persisted reviewable lifecycle artifact.
3. One complete stack workflow, then safety and cross-platform acceptance.
4. Implement Rayed-led, provider-configurable parallel orchestration across the named council, using the detailed [council scope](../lord-ide/docs/council-orchestration.md).

For the implementation overview and exact caveats, see [PROJECT.md](./PROJECT.md) and [architecture.md](../lord-ide/docs/architecture.md).
