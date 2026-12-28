# Rayed Council Orchestration — Implementation Scope

**Priority:** Flagship multi-agent capability, implemented after the three foundation steps in [the project plan](../../.planning/PROJECT.md): native editor foundation, DevOps language graph, and one reviewable lifecycle vertical slice.

**Status:** Future scope. The named council registry, personas, workflow plan/routing helpers, and legacy agent mappings exist. The IDE does not yet run a Rayed-led, independently model-backed council. Registry definitions and prompts are not evidence that all agents are running or that their listed grants are enforced.

## Product goal

The user chooses the LLMs that power LORD. Rayed and the nine council specialists are role-specific agent instances that use those LLMs to plan and perform work. LORD supplies the orchestration, context, tool contracts, permissions, coordination, review, and evidence. The model is the reasoning backend; the council is the product’s work structure.

Users should be able to use supported hosted models, their own provider credentials, or local models such as Ollama, subject to the model and provider adapters LORD actually supports. The system should allow a user-selected default model, per-agent model assignments, and optional policy-based routing. No model should be silently substituted when a provider fails or a user’s configured tier is unavailable.

## Council roster

| Member | Responsibility | Expected contribution |
|---|---|---|
| **Rayed** | Supreme orchestrator | Clarifies the goal when needed, decomposes it into a dependency-aware plan, assigns work, monitors progress, resolves conflicts, requests review, and synthesizes the final result. |
| **Ray** | Terminal and execution | Runs approved shell, project task, and process workflows through the universal runner; reports commands, output, duration, and exit status. |
| **Hans** | Code implementation | Produces code changes, refactors, and fixes as reviewable workspace proposals. |
| **Hachi** | Testing and QA | Chooses and runs relevant unit, integration, container, and browser checks; reports failures and coverage gaps. |
| **Leon** | DevOps and cloud | Handles CI/CD, containers, Kubernetes, infrastructure configuration, plans, and deployment workflows under risk policy. |
| **Arthur** | Systems architecture | Reviews boundaries, dependencies, contracts, migration direction, and architecture consequences. |
| **Morpheus** | Data science and research | Handles data analysis, notebooks, API/library research, and evidence-backed technical investigation. |
| **Oneirous** | UI/UX | Reviews interaction design, accessibility, visual consistency, design tokens, and frontend behavior. |
| **Yor** | Security and performance | Reviews threat surfaces, secrets, dependencies, policy, permissions, and measured performance findings. |
| **Arima** | Extensions and ecosystem | Handles extension lifecycle, MCP connectors, provider/tool compatibility, and API ecosystem integration. |

Each agent gets a dedicated role prompt, model policy, tool-grant policy, output schema, and evaluation set. Members can share an underlying provider or model, but remain separate agent instances with different responsibilities and scoped task state.

## Model and provider routing

The council must support three user-facing modes:

1. **One model for the council:** use the user’s selected model for Rayed and specialists, with different system prompts and tool access.
2. **Per-agent assignments:** configure Rayed, Hans, Hachi, and other members independently, including local and hosted providers where supported.
3. **Policy-based routing:** optionally select among user-authorized models by task class, capability, context limits, latency, availability, and user-defined cost budget.

Rayed is itself an LLM-backed agent. It plans and coordinates work; the scheduler and policy engine enforce concurrency and permissions. The LLM must not be allowed to grant itself tools, change model policy, bypass approval, or silently cross the user’s free/paid/local preference.

If the product offers a hosted free tier, define its quota, rate limits, privacy behavior, model quality bounds, and fallback behavior explicitly. Paid and BYOK routes must identify which provider receives a request. Local model calls should follow the same agent contract while respecting the machine’s available throughput and context size.

## Orchestration architecture

```mermaid
flowchart TD
    User[User request and model policy] --> Rayed[Rayed: plan and coordinate]
    Rayed --> DAG[Task DAG with owners, dependencies, and risk]
    DAG --> Scheduler[Provider-aware scheduler]
    Scheduler --> Ray[Ray]
    Scheduler --> Hans[Hans]
    Scheduler --> Hachi[Hachi]
    Scheduler --> Leon[Leon]
    Scheduler --> Arthur[Arthur]
    Scheduler --> Morpheus[Morpheus]
    Scheduler --> Oneirous[Oneirous]
    Scheduler --> Yor[Yor]
    Scheduler --> Arima[Arima]
    Ray --> Context[Versioned shared run context and artifacts]
    Hans --> Context
    Hachi --> Context
    Leon --> Context
    Arthur --> Context
    Morpheus --> Context
    Oneirous --> Context
    Yor --> Context
    Arima --> Context
    Context --> Scheduler
    Context --> Rayed
    Rayed --> Review[Integrate, resolve conflicts, verify evidence]
    Review --> Approval[Human approval for remote mutation]
    Approval --> Rayed
    Rayed --> User
```

### Run phases

1. **Intake:** Rayed receives the user’s goal, selected workspace, provider policy, permissions, and any attached lifecycle run.
2. **Plan:** Rayed creates a typed task DAG. Every task has an owner, expected artifacts, dependencies, workspace scope, tool-risk ceiling, deadline, and completion checks.
3. **Dispatch:** the scheduler starts independent tasks concurrently, subject to the user’s concurrency limit, provider rate limits, local compute, and token/cost budgets. Dependent tasks wait for required artifacts.
4. **Work:** agents use the shared context, communicate through typed events, and return structured results and proposed artifacts. Long-running tasks publish progress, blockers, and cancellation state.
5. **Integrate:** Rayed reconciles findings, detects conflicts, asks for clarification or reassignment, and merges only compatible proposals. Hachi and Yor review when the task risk or changed files call for them.
6. **Verify and report:** the system attaches test/scan/plan/runtime evidence, reports remaining gaps, and asks for approval before any remote-mutating action.

“Synchronous and parallel” means the user sees one coordinated run with live progress and ordered state transitions, while independent agent tasks execute concurrently. The council must not force all nine specialists to run for every request. A user may explicitly request a full-council review; ordinary work should dispatch only relevant specialists and required reviewers.

## Shared context and communication

All members must be able to access the complete run context, but the system should not paste every agent’s full transcript into every model request. That wastes context, increases cost, and makes stale or contradictory state more likely.

The shared run store is the source of truth and should include:

- User request, plan revisions, task graph, assignments, status, and decisions.
- Workspace identity, branch, relevant files, immutable content/version references, diagnostics, and current diff.
- Tool calls, permission decisions, command parameters, outputs, errors, timings, and cancellation state.
- Agent messages, findings, questions, proposed edits, review results, and evidence references.
- Provider/model identity and run-level usage metadata, without exposing credentials in prompts or artifacts.

Every agent can retrieve any authorized run artifact. Each model call receives the shared run summary, its assigned task, relevant context, and changes since its last context version. Agents can request more history or artifacts when needed. New shared events become visible through context deltas, and the runtime records which context version each task used.

Use typed events such as `task.assigned`, `task.started`, `task.progress`, `finding.created`, `artifact.proposed`, `question.raised`, `task.blocked`, `task.completed`, `review.accepted`, and `review.rejected`. Events include run ID, task ID, agent, context version, timestamps, and artifact references. Preserve the event log so a run can be audited and resumed.

## Concurrency, edits, and permissions

- Parallelize analysis and independent tasks. Represent dependencies in the task DAG instead of relying on message timing.
- Assign ownership or file/resource leases when two agents could change the same target. Detect version drift before applying proposals.
- Agents return proposed changes. A controlled apply step checks the base version, workspace boundary, diff, and permission tier before writing.
- Enforce tool grants in a central broker. The council registry’s `toolGrants` metadata is not a security boundary until the broker checks it for every call.
- Use explicit tiers for `read`, `local-write`, and `remote-mutate`. Remote mutation requires user approval tied to the exact target and action.
- Apply timeouts, cancellation, retry policy, provider failure handling, idempotency, and bounded retries per task.
- Keep secrets out of shared context, prompts, event payloads, and logs. Provide agents only the credentials required for an approved action.
- Record model/provider failures and partial completion. Rayed must distinguish “failed,” “blocked,” “not run,” and “passed”; it must not report unverified work as complete.

## ML scope

Start without training a LORD-specific model. Use existing provider LLMs for task decomposition and specialist work, and deterministic policies for authorization and state transitions.

Optional ML-assisted routing and retrieval can later:

- Recommend specialist assignments and likely dependencies.
- Retrieve relevant files, prior decisions, and similar completed runs.
- Detect duplicate findings, likely conflicts, and missing evidence.
- Estimate uncertainty and recommend another specialist review.

The router may select only among models the user has enabled. Every recommendation must be observable and overridable. Learn from user-approved assignments and review outcomes only under an explicit privacy and retention policy. ML confidence never grants permissions or approves a deploy.

## Acceptance criteria

The council phase is complete only when all of the following are demonstrated:

- The IDE can start Rayed and named specialists as separate LLM-backed agents, using user-configured hosted, BYOK, and supported local model profiles.
- Provider/model assignment is visible per run and, when configured, per agent. Quotas, concurrency limits, and fallback behavior are explicit.
- Rayed creates a task DAG, schedules independent work concurrently, waits for dependencies, and exposes live progress and cancellation.
- Every specialist can access the full authorized shared run context through versioned retrieval and receives updates without having all raw transcripts duplicated in every prompt.
- Typed inter-agent events and structured results are persisted and replayable. Rayed can resume or clearly report partial/failed runs.
- Tool grants are enforced by the runtime broker, file proposals are conflict-checked, and remote mutations require exact-action user approval.
- Hachi and Yor can be assigned mandatory verification tasks according to policy. Rayed cannot mark work complete without required evidence.
- Tests cover scheduling, context freshness, permission enforcement, provider failure, cancellation, conflicting edits, retries, and partial completion. Acceptance also includes a real end-to-end run with at least two providers and a local-model profile where available.

## Existing implementation versus this scope

The repository currently has a ten-member council registry, persona prompts, tool-grant metadata, keyword routing, workflow planning helpers, and five legacy agent roles used by the main UI/runtime path. This scope requires wiring named council instances to LLM/provider selection, connecting Rayed to real parallel task execution, persisting shared context and events, and enforcing grants and review policy. Do not describe the council as fully orchestrating ten agents until the acceptance criteria above are met.
