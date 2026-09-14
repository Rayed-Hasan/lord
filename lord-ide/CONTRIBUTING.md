# Contributing to LORD IDE

First — thank you. LORD IDE is open source and gets better with every contribution.

---

## Ways to Contribute

- **Bug reports** — open an issue with the bug report template
- **Feature requests** — open an issue with the feature request template
- **Code** — fix a bug, implement a feature, or improve performance
- **Agent Skills** — write a new skill JSON file in `packages/extensions/skills/`
- **MCP Connectors** — add a new server entry to `packages/mcp-hub/src/registry/index.ts`
- **Docs** — improve the README, ARCHITECTURE.md, or inline code comments
- **Tests** — add Playwright e2e tests or Testcontainers integration tests

---

## Development Setup

### Prerequisites

- **Node.js** 20+ — [nodejs.org](https://nodejs.org)
- **pnpm** 9+ — `npm install -g pnpm`
- **Git**
- **Rust** (optional, for the `claw` CLI agent) — [rustup.rs](https://rustup.rs)
- **Docker** (optional, for Testcontainers) — [docker.com](https://docker.com)

### Getting Started

```bash
# 1. Fork and clone
git clone https://github.com/YOUR_USERNAME/lord-ide.git
cd lord-ide

# 2. Install dependencies
pnpm install

# 3. Build all packages
pnpm build

# 4. Start the web IDE for development
pnpm dev:web

# 5. In a separate terminal, start the desktop app (optional)
pnpm dev:desktop
```

The web IDE runs at `http://localhost:3000`.  
The website runs at `http://localhost:4000`.

---

## Project Structure

```
lord-ide/
├── apps/
│   ├── desktop/      # Electron desktop app
│   ├── web/          # Next.js web IDE
│   └── website/      # lordide.dev marketing site
├── packages/
│   ├── core/         # Shared types, utils, event bus, config
│   ├── agent-runtime/# Agents, providers, BYOA, skills engine
│   ├── mcp-hub/      # MCP server registry and lifecycle
│   ├── cli/          # `lord` CLI + claw agent integration
│   ├── testing/      # Playwright + Testcontainers
│   ├── ui/           # Shared React components + theme
│   ├── public-apis/  # Public API registry
│   └── extensions/   # Built-in skills + hooks
├── docs/             # Extended documentation
└── scripts/          # Build, release, and CI scripts
```

---

## Making Changes

### Branch Naming

```
feat/short-description      # New feature
fix/short-description       # Bug fix
refactor/short-description  # Refactoring
docs/short-description      # Documentation only
test/short-description      # Test additions
```

### Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(agent-runtime): add Mistral provider support
fix(mcp-hub): reconnect on process crash
refactor(core): simplify event bus typing
docs(architecture): add MCP connection diagram
test(testing): add Playwright tests for agent sidebar
```

### Before Opening a PR

```bash
# Type check
pnpm typecheck

# Lint
pnpm lint

# Format
pnpm format

# Tests
pnpm test

# E2e (requires running web server)
pnpm dev:web &
pnpm test:e2e
```

All checks must pass. The CI will verify them on every PR.

---

## Adding a New Agent Skill

Skills are plain JSON — no code required:

1. Create `packages/extensions/skills/my-skill.json`:

```json
{
  "id": "my-skill",
  "name": "My Skill",
  "description": "What this skill does in one sentence.",
  "prompt": "The full prompt that gets sent to the agent when this skill is invoked. Be specific about output format and what the agent should do.",
  "tags": ["relevant", "tags"],
  "author": "your-github-handle",
  "version": "1.0.0",
  "shortcut": "/my-skill"
}
```

2. The skill is automatically available via `/my-skill` in the agent sidebar.
3. Add a changeset: `pnpm changeset` → select `@lord/extensions` → `patch`

---

## Adding an MCP Connector

1. Add an entry to `packages/mcp-hub/src/registry/index.ts`:

```typescript
{
  id: 'lord-my-service',
  name: 'my-mcp-package',
  displayName: 'My Service',
  description: 'What this connector does.',
  icon: 'IconName',  // from lucide-react
  homepage: 'https://...',
  command: 'npx',
  args: ['-y', 'my-mcp-package'],
  env: { MY_API_KEY: '' },
  category: 'devtools',  // filesystem|git|database|cloud|communication|browser|search|devtools|custom
  enabled: false,
  requiresAuth: true,
  authFields: ['MY_API_KEY'],
  tags: ['relevant', 'tags'],
},
```

2. Test it by enabling it in the MCP Hub panel.
3. Add a changeset targeting `@lord/mcp-hub`.

---

## Adding a New AI Provider

1. Create a class in `packages/agent-runtime/src/providers/index.ts` implementing `LLMProvider`
2. Add a case in the `createProvider()` factory function
3. Add metadata to `PROVIDER_METADATA` in `packages/agent-runtime/src/byoa/index.ts`
4. Add `AIProvider` type to `packages/core/src/types/index.ts`
5. Add default model to `DEFAULT_MODELS` in `packages/core/src/constants/index.ts`

---

## Changesets

LORD uses [Changesets](https://github.com/changesets/changesets) for versioning.

Every PR that changes package behavior needs a changeset:

```bash
pnpm changeset
# Follow the prompts — select packages, bump type (patch/minor/major), write summary
```

---

## Code Style

- TypeScript everywhere — no `any`, use proper types
- `strict: true` — all tsconfig files inherit from `tsconfig.base.json`
- Prettier for formatting — run `pnpm format` before committing
- ESLint for linting — `pnpm lint`
- File names: `kebab-case.ts` for modules, `PascalCase.tsx` for React components
- Exports: named exports preferred, avoid barrel files with too many re-exports
- No `console.log` in library code — use the event bus or structured logging

---

## Pull Request Guidelines

- Keep PRs focused — one feature or fix per PR
- Write a clear description explaining the what and why
- Reference any related issues (`Closes #123`)
- Add tests for new functionality
- Update docs if you change public APIs
- Screenshots/recordings for UI changes

---

## Getting Help

- **Discord** — [discord.gg/lordide](https://discord.gg/lordide) — fastest response
- **GitHub Discussions** — [github.com/lordide/lord-ide/discussions](https://github.com/lordide/lord-ide/discussions)
- **GitHub Issues** — for bugs and tracked feature requests

---

## Code of Conduct

Be kind. Be direct. No harassment, discrimination, or gatekeeping.
Assume good intent. Ask questions before accusing.
