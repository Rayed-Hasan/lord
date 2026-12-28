# Agents and workspace tools

The IDE includes five agent roles. They share the runtime and model-provider layer; the role mainly selects the system prompt.

| Role | Intended focus |
|---|---|
| Architect | System design and implementation planning |
| Code | Code changes, explanations, and debugging |
| Test | Test generation and testing workflows |
| DevOps | CI/CD, containers, infrastructure, and operations |
| Research | Research and API registry questions |

The code also defines a named **Rayed Council**: Rayed plus Ray, Hans, Hachi, Leon, Arthur, Morpheus, Oneirous, Yor, and Arima. The registry contains their personas, responsibility descriptions, legacy-role mappings, and declared tool grants. Workflow planning/routing references council names, but the main UI/runtime still creates the five legacy roles. It does not yet run the full council as independently model-backed parallel agents, and declared grants are not themselves enforcement. The complete target architecture, context model, provider routing, concurrency rules, safety requirements, and acceptance criteria are in [Rayed Council Orchestration](./council-orchestration.md).

## Workspace context and actions

The web agent sidebar can attach the active file. The runtime also accepts explicit context-file paths and reads their contents under workspace-root checks. Agents can request these workspace tools using the runtime’s `<lord_tool>` protocol:

- `read_file` reads a workspace file (up to the runtime’s configured character/size limits).
- `list_dir` lists entries in a workspace directory.
- `search_workspace` searches text using the Rust utility when available, with a Node fallback.
- `propose_edit` creates a Fast Apply or Slow Apply proposal. The UI presents the edit for user review and only writes it after the user applies it.
- `mcp_call` invokes a tool exposed by a running MCP server.

The runtime allows up to four tool-response turns by default. This is not an unrestricted autonomous shell loop: terminal, test, and DevOps dispatchers are available elsewhere in the application, but are not all exposed as agent tools. Proposed file edits are the current workspace-write path.

## Sessions and streaming

The sidebar keeps local session state and reads server-sent events from `/api/agent`. Each request can select an agent role, provider, skill, workspace root, active file, and context files. Session persistence across app restarts is not implemented by this UI state.

## Skills

Skills add prompt guidance to a turn. Built-in skills and the custom-skill loading format are documented in [Skills](./SKILLS.md). A skill is not a privileged tool; tool access still comes from the runtime’s explicit handlers.

## Providers

Provider setup and behavior are in [BYOA](./byoa.md). `lord-free` tries the configured hosted LORD endpoint, then falls back to a deterministic offline response. That fallback is an explanatory mirror, not a full local language model.

## Current limits

- The runtime uses textual tool-call tags rather than provider-native structured function calling.
- MCP tools are listed to the agent only for servers currently running; there is no automatic start of every catalog entry.
- The agent does not yet have a unified run artifact that records tool calls, risk tiers, scanner results, infrastructure plans, approvals, and post-deploy checks.
- Agent response text and edit proposals are not yet a complete auditable task history across restarts.
