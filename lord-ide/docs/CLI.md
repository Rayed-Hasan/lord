# CLI reference

The `@lord/cli` package exposes `lord` and `claw` binaries. Build the package first or run the compiled entry point from a local install.

## Commands present in the `lord` entry point

```text
lord ask "<prompt>" [--agent architect|code|test|devops|research]
lord chat
lord claw <native-claw-arguments...>
lord skills
lord apis [search terms...]
lord mcp list
lord mcp start <id>
lord mcp stop <id>
lord test <spec-file>
lord help
```

`lord ask` uses the TypeScript `AgentRuntime` and streams one response. `lord chat` opens its interactive agent REPL, which also supports `/agent`, `/skills`, and `/apis` commands. These CLI paths are separate from the IDE’s workspace-aware tool loop and proposed-edit review UI.

`lord apis` searches the local public API registry. It does not establish that the full intended public API catalog or generated SDK workflow is complete.

`lord mcp list/start/stop` uses the runtime MCP manager. `lord test` routes Playwright spec files to `PlaywrightRunner` and other files to the Node Testcontainers runner. Test execution depends on the local project setup and supporting tools.

`lord claw` delegates to the native Rust claw binary. If the binary is missing, the CLI reports how to build it and how to use the TypeScript agents; it does not substitute an equivalent local generative model.

## Current limits

- `lord ask` and the interactive CLI create an `AgentRuntime` without a workspace root, so they do not get the IDE’s workspace tools by default.
- The CLI registry and API search are useful entry points, but are not the planned complete integration and API ecosystem.
- There are no CLI commands yet for exporting the planned persisted lifecycle-run artifact.
- CLI command presence does not establish cross-platform packaging or end-to-end acceptance.
