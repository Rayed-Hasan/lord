# LORD IDE — MCP Hub Guide

The MCP Hub is LORD's connection layer. It manages MCP servers that give agents real capabilities: reading files, querying databases, controlling browsers, searching the web, and more.

## Default Servers (always on)

These start automatically with every workspace:

| Server | Package | What it does |
|---|---|---|
| Filesystem | `@modelcontextprotocol/server-filesystem` | Read/write files in the workspace |
| Git | `@modelcontextprotocol/server-git` | History, diffs, blame, branches |
| Memory | `@modelcontextprotocol/server-memory` | Persistent agent memory across sessions |
| Fetch | `@modelcontextprotocol/server-fetch` | HTTP requests during agent tasks |
| Sequential Thinking | `@modelcontextprotocol/server-sequential-thinking` | Step-by-step reasoning |
| Playwright | `@playwright/mcp` | Real browser control |

## Enabling Additional Servers

Open **Settings → MCP Hub** in the IDE, or edit `~/.lord-ide/config.json`:

```json
{
  "mcpServers": [
    {
      "id": "lord-github",
      "name": "@modelcontextprotocol/server-github",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "ghp_..." },
      "category": "git",
      "enabled": true
    }
  ]
}
```

## Adding a Custom MCP Server

Any MCP-compatible server works:

```json
{
  "id": "my-custom-server",
  "name": "my-mcp-server",
  "command": "npx",
  "args": ["-y", "my-mcp-server", "--some-flag"],
  "env": { "MY_API_KEY": "..." },
  "category": "custom",
  "enabled": true
}
```

## From the CLI

```bash
# List configured servers
lord mcp list

# Browse the registry
lord mcp registry
lord mcp registry --category databases
```
