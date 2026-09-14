# LORD IDE — CLI Reference

## `lord` CLI

```bash
lord [command] [options]
```

### Commands

#### `lord claw [prompt]`
Run a claw CLI agent prompt in your terminal.

```bash
# One-shot prompt
lord claw "explain this codebase"
lord claw "write a Dockerfile for this Node.js app" --model claude-3-5-sonnet

# Interactive session
lord claw

# With a specific provider
lord claw "refactor auth.ts" --provider openai --model gpt-4o
```

#### `lord doctor`
Check LORD IDE and claw agent health.

```bash
lord doctor
# ✓ claw binary: found
# ✓ API key: configured (anthropic)
# ✓ Config: ~/.lord-ide/config.json
# ✓ Version: 0.1.0
```

#### `lord status`
Show current configuration.

```bash
lord status
# Default provider: anthropic
# Configured providers: lord-free, anthropic, openai
# MCP servers: 6 enabled
```

#### `lord agent run <type> <prompt>`
Run an agent directly from the terminal.

```bash
lord agent run code "Add input validation to the login form"
lord agent run test "Write Playwright tests for the checkout page"
lord agent run devops "Create a GitHub Actions CI pipeline"
lord agent run architect "Design a notification service"
lord agent run research "Best TypeScript ORMs in 2025"
```

#### `lord agent skill <name>`
Run a built-in skill.

```bash
lord agent skill review src/auth/
lord agent skill build
lord agent skill security src/api/
lord agent skill spec "Real-time chat feature"
```

#### `lord agent list`
List all agents and skills.

#### `lord agent providers`
List configured AI providers.

#### `lord mcp list`
List configured MCP servers.

#### `lord mcp registry`
Browse available MCP integrations.

```bash
lord mcp registry
lord mcp registry --category databases
```

#### `lord project init`
Initialize LORD IDE in a project.

```bash
lord project init
# ✓ LORD IDE initialized
#   .lord/config.json — project configuration
#   .lord/skills/     — custom agent skills
```

---

## `claw` Terminal Agent

The `claw` binary (Rust) is the terminal-native AI agent. Available in every LORD IDE terminal.

```bash
# Prompt
claw "write unit tests for auth.ts"
claw prompt "explain this error" --model claude-3-5-sonnet

# Interactive session
claw

# Health check
claw doctor

# Status
claw status
```

### Install claw

```bash
# Build from source (recommended)
cargo install --path ./claw-src/rust --force

# Or build via LORD
pnpm build:claw

# Verify
claw doctor
```

### Supported Providers for claw

Set the appropriate environment variable:

```bash
export ANTHROPIC_API_KEY="sk-ant-..."   # Anthropic Claude
export OPENAI_API_KEY="sk-..."          # OpenAI GPT
export GROQ_API_KEY="gsk_..."           # Groq
# Ollama: no key needed, just set baseURL
```
