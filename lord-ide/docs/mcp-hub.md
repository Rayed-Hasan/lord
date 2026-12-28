# MCP Hub

`@lord/mcp-hub` provides a catalog of MCP server configurations, starts selected servers as child processes, discovers their tools, and invokes tools over stdio JSON-RPC. The agent runtime can expose tools from running servers and dispatch an `mcp_call` request.

## Catalog and startup

Catalog entries are surfaced by the MCP panel/API. They are **available to start**, not all automatically started. Starting an entry may require its executable/package manager and required credentials to be installed/configured. The process manager records stopped, starting, running, error, and missing-environment states.

The built-in catalog includes filesystem/Git, forge, database, cloud, browser, search, communication, and developer-tool integrations. Check the in-app catalog for the current entries; catalog presence does not guarantee a server is installed, authenticated, or compatible with the local environment.

## Agent access

The runtime discovers tools from servers that are already running and includes their names/descriptions in the prompt. The agent can call a discovered tool through its `mcp_call` handler. MCP tool argument schemas are not currently represented in the runtime’s `MCPServerTool` type; calls are passed through to the selected server, which validates them.

## Custom servers

The hub accepts server configuration with an ID, command, arguments, environment, category, and enabled flag. Configuration is managed by the application settings/config layer. Treat configured MCP commands and credentials as privileged local integrations: the server runs as a child process with the user’s permissions.

## CLI status

The `lord mcp list` command reports configured servers from the CLI config. The CLI registry command is a small static listing and does not call the runtime catalog. Starting/stopping a server and agent tool invocation are implemented through the desktop/runtime paths, not as CLI subcommands today.

## Current limits

- Catalog entries are not evidence of successful connection or tool execution.
- There is no automatic startup of all “zero config” entries.
- Tool call results are not yet persisted into a lifecycle run artifact with approvals and evidence.
- The hand-written stdio protocol layer needs broader interoperability testing against the catalog’s server implementations.
