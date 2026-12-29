# LORD IDE — Industry Readiness Roadmap

**Purpose:** make “industry-ready” a staged, testable product goal rather than a promise that LORD supports every OS, workload, extension, and enterprise policy on day one.

**Audience strategy:** start with individual developers, learners, and small teams who want an AI-native workspace. Do not position the first release as a replacement for every mature enterprise IDE workflow. Build a dependable daily tool for the first audience, then widen platform and organization support as usage and customer evidence justify it.

**Scale milestones:** approximately 0–5,000 MAU for V1 product-market fit, 5,000–10,000 MAU for V2 expansion, and 10,000+ MAU for V3/industry expansion. These are business milestones, not capacity guarantees. For a local-first desktop IDE, MAU alone does not determine backend capacity: measure peak concurrent users of LORD services, model requests/streaming concurrency, marketplace/download traffic, update traffic, support load, and provider quotas separately.

## Readiness principles

- Protect user work and secrets from the first public release. Formal certifications can wait; sound save, recovery, permission, and privacy boundaries cannot.
- Support a declared platform and project-size matrix, then expand it based on evidence. Do not claim broad compatibility from one developer machine.
- Define performance and reliability targets before optimizing. Measure p50/p95/p99, not only a best-case run.
- Keep core editor work local and responsive. Network calls, indexing, model inference, and plugin work must not block typing or painting.
- Preserve user choice for model providers and disclose when prompts or files leave the machine. Do not silently route to a different model or paid tier.
- Gate launches on user-visible outcomes: data recovery, crash-free workflows, useful language support, and predictable updates.
- Treat telemetry as optional and privacy-reviewed. Never collect source text, secrets, or raw prompts as default diagnostic telemetry.

## Three-version product plan

### V1 — AI-native daily IDE for individuals and small teams

**Target:** first dependable release; business goal around 5,000 MAU. Focus on beginner and individual developer onboarding, core coding, agent help, and a clear local workflow.

**Product priorities:**

1. Build the text engine and extensible shell foundation: correct editing, file buffers, tabs, save/restore, search, and responsive rendering. Use Rust + GPUI as the intended native editor direction. Validate a provisional p95 keypress-to-visible-frame target of 12 ms on a declared reference machine; do not market the target until measurement confirms it.
2. Ship a useful first language-intelligence set: Tree-sitter for structured parsing where available; LSP for semantic features; schemas and purpose-built language support for the first operations languages. Finish LSP lifecycle handling for slow startup, cancellation, crashes, workspace roots, and large projects. Include DAP for the first supported debugging workflows if it fits the initial stack; do not make DAP a prerequisite for basic language support.
3. Deliver the integrated terminal, Git, project search, and universal runner for common build/test/run tasks. The terminal must be a real PTY-backed terminal with shell lifecycle and output handling. Git needs understandable diffs and a safe merge-conflict path.

**V1 quality floor across all nine areas:**

- Crash-consistent saves, dirty-buffer recovery, and external-change detection. Use atomic replacement where the platform permits; preserve file metadata and handle symlinks deliberately. State measurable recovery objectives instead of promising impossible absolute zero loss.
- Basic protection for workspace boundaries, credentials, agent tool permissions, and model-provider disclosure.
- Keyboard-accessible core flows, usable contrast, and an initial screen-reader check for critical navigation and editor actions.
- Signed installers for the operating systems V1 actually supports, an update rollback/recovery path, and clear support/known-issue information.
- Background/cancellable indexing and project scans, no unbounded memory growth, and defined large-file behavior. Keep unsupported huge/binary/generated files from freezing the UI.
- Built-in extension points and first-party skills are fine; do not expose an unrestricted third-party plugin marketplace before permissions and isolation are ready.

**V1 exit gate:** a new user can install on a supported OS, open a representative project, edit without data loss, get language help, use Git and the terminal, run a task, and use an LLM-backed agent without the core UI freezing or silently exposing workspace data. Run recovery, performance, and platform checks on clean environments. Establish crash-free session and recovery success targets from an instrumented beta before public claims.

### V2 — Broader daily-driver coverage and ecosystem

**Target:** expand after the product is useful and stable for the V1 audience; business milestone around 5,000–10,000 MAU.

**Product priorities:**

- Extend language, LSP, DAP, test, and runner coverage based on actual project telemetry and user requests.
- Add remote development over SSH/containers where the workspace boundary and tool permissions are explicit.
- Introduce a limited extension manager: declared capabilities, permission prompts, signed/publisher metadata where available, compatibility checks, disable/rollback, and a curated Open VSX subset only after a compatible extension host exists.
- Improve settings/keybinding/theme import, diagnostics, crash triage, stable/beta channels, and rollback for bad releases.
- Exercise mixed-DPI, multi-monitor, Wayland/X11, Windows, and macOS behavior across a declared device matrix; expand screen-reader and keyboard coverage.
- Add opt-in, privacy-preserving product and reliability telemetry to identify crashes, slow starts, language-server failures, and update issues.
- Set service SLOs and error budgets for hosted components. Pause risky rollout or feature expansion when reliability consumes the agreed error budget; use metrics such as availability, latency, failed model runs, and update success. See [Google SRE service best practices](https://sre.google/sre-book/service-best-practices/).

**V2 exit gate:** supported daily workflows remain reliable across the expanded OS/project matrix; release rollback is practiced; extensions are permissioned and recoverable; provider capacity and product-service concurrency have been load-tested against measured peaks with headroom.

### V3 — Industry and enterprise readiness

**Target:** pursue only when customer demand, support capacity, and operational evidence justify it; 10,000+ MAU is a planning milestone, not the sole trigger.

**Product priorities:**

- Enterprise identity, organization policy, MDM-managed settings, admin controls, audit exports, and deployment/extension policy.
- Corporate network support: custom CA roots, TLS-inspecting proxies, VPNs, authenticated proxies, offline/air-gapped operation, and controlled update/extension mirrors.
- Strong extension supply-chain controls: verified publishers, signed packages, scanning, review workflows, rapid revocation/kill switch, and reproducible release provenance.
- Compliance program and evidence appropriate to the target market, potentially including SOC 2 or ISO 27001 readiness/certification. These are organizational programs, not a feature toggle.
- Broader localization, accessibility conformance, hardware/driver validation, crash symbolication, privacy review, incident response, and support commitments.
- Full remote development and team collaboration only with access control, data retention, auditability, and recovery semantics clearly defined.

**V3 exit gate:** independent security/reliability reviews, documented operational ownership, tested incident and release rollback procedures, contractual privacy/data handling, and customer-specific acceptance on the supported enterprise matrix.

## Nine challenge areas by version

| # | Challenge | V1: reliable core | V2: broaden and harden | V3: industry/enterprise |
|---:|---|---|---|---|
| 1 | **Text engine** | Correct buffers, save/restore, undo/redo, search, Unicode baseline, input methods, measurable latency, large-file fallback. | Multi-cursor and advanced editing, RTL/bidi, shaping/ligatures, soft-wrap and memory/load testing across hardware. | Broad locale/input validation, long-session stability, specialized accessibility and large-workspace performance commitments. |
| 2 | **Language intelligence and debugging** | Core language LSPs; Tree-sitter where useful; ops schemas and first DevOps language slice; robust process lifecycle; initial DAP workflow where feasible. | More HCL/YAML/Helm/Dockerfile/shell/Rego/SQL/PromQL/LogQL coverage, semantic features, debugger adapters, monorepo/index recovery. | Supported language matrix with conformance, extension-provided language support, managed toolchains, and enterprise policy integration. |
| 3 | **Terminal, Git, remote development** | PTY terminal, shell lifecycle, search, Git diff/stage/commit, understandable merge-conflict resolution, universal local task runner. | SSH/container remote workspaces, reconnect/recovery, remote Git and task execution with explicit trust boundaries. | Managed remote environments, identity/policy integration, reliable network changes, organization templates and audit. |
| 4 | **Extensions, updates, OS polish** | First-party extension points; signed installers; safe update and rollback; test a narrow supported OS set. | Permissioned extension manager and curated registry compatibility; stable/beta channels; wider hardware/window-system testing. | Verified publisher/extension governance, private registries, enterprise rollout controls, rapid revocation, broad OS/hardware support. |
| 5 | **Reliability and data safety** | Atomic-save strategy, crash journal/hot exit, dirty-buffer recovery, external-file conflict detection, corruption/failure tests. | Long-session, branch-switch, disk-full, process-kill, and update recovery testing; repair tools and actionable diagnostics. | Measured recovery SLOs, incident response, data-retention controls, enterprise backup/restore and audit policies. |
| 6 | **Hostile-workload performance** | No blocking UI work; cancellation; lazy startup; defined big-file behavior; p95 input/paint and memory budgets. | Load-test monorepos, many tabs/LSPs, huge JSON/minified files, caches, leaks, cold/warm restore, and low-end hardware. | Sustained large-workspace profiles, regression gates across hardware classes, fleet-level crash/perf trend analysis. |
| 7 | **Security and enterprise readiness** | Workspace/tool permission boundaries, secret-safe logging, explicit provider disclosure, basic dependency/build provenance. | Extension permissions/scanning, enterprise proxy and custom CA support, opt-in telemetry, audit/review improvements. | SSO/MDM policy, air-gap support, compliance evidence, organization-wide controls, incident and vulnerability response program. |
| 8 | **Platform, input, accessibility** | Keyboard-first core flows, contrast, baseline screen-reader testing, Unicode/IME correctness on supported platforms. | NVDA/JAWS/VoiceOver/Orca workflows, mixed DPI, fractional scaling, Wayland/X11, AltGr/dead keys, localization expansion. | Accessibility conformance and localization commitments; expanded GPU/driver and device matrix with tested fallbacks. |
| 9 | **Ecosystem, docs, operations** | Beginner onboarding, troubleshooting docs, release notes, support channel, crash-safe update and rollback. | Extension-author docs, import keybindings/settings/themes, symbolicated crash triage, staged releases and rollback metrics. | Enterprise support commitments, private ecosystem, formal release/change controls, incident playbooks, compliance documentation. |

## Capacity and launch measures

Do not use MAU as the only scaling trigger. Track separately:

- Local app health: launch time, p95/p99 input-to-frame latency, memory by project size, crash-free sessions, recovery success, LSP/DAP restart and failure rates.
- Hosted service load: peak concurrent sessions, model calls and streams per second, queue time, provider errors/rate limits, tokens and spend per active user, and cost headroom.
- Distribution/ecosystem load: update checks/download concurrency, artifact size, extension downloads, registry availability, signature verification failures, and rollback success.
- Product quality: onboarding completion, task success, repeat use, support issue categories, opt-in feedback, and defect escape rate.

Instrument services with privacy-reviewed metrics, traces, and logs; OpenTelemetry is a vendor-neutral framework for generating and exporting these signals, not a backend by itself. [OpenTelemetry overview](https://opentelemetry.io/docs/what-is-opentelemetry/). Keep source code, secrets, and raw prompts out of default telemetry.

Define SLOs and error budgets for services users depend on, then use them to make release decisions. SLOs should describe user outcomes rather than internal activity counts. [Google SRE](https://sre.google/workbook/error-budget-policy/).

## Current documentation coverage

The project docs already state the Rust + GPUI direction, language-graph work, lifecycle goal, some release limitations, and several security boundaries. They did not previously contain this complete nine-area readiness matrix or V1/V2/V3 gates. This file is the roadmap source for those quality requirements; [REQUIREMENTS.md](./REQUIREMENTS.md) remains the implementation-status view.
