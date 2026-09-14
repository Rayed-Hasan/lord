# LORD IDE — Agent Skills

Skills are reusable AI-powered commands you invoke with a `/` prefix in the agent sidebar or `lord agent skill` CLI command.

## Built-in Skills

| Skill | Shortcut | What it does |
|---|---|---|
| Build & Fix | `/build` | Compiles the project and fixes errors automatically |
| Code Review | `/review` | Structured review: Critical / Major / Minor / Suggestion |
| Ship | `/ship` | Generates commit message, runs tests, drafts PR description |
| Write Spec | `/spec` | Full technical spec from a feature description |
| Simplify | `/simplify` | Reduces complexity without changing behavior |
| Security Audit | `/security` | OWASP-based vulnerability scan with fixes |
| Document | `/document` | JSDoc, README sections, and usage examples |
| Web Performance | `/webperf` | Core Web Vitals audit with specific fixes |

## Using Skills

**In the Agent Sidebar:**
```
/review
/build
/spec Add user authentication with OAuth
```

**From the CLI:**
```bash
lord agent skill review src/auth/
lord agent skill build
lord agent skill spec "Add real-time notifications using WebSockets"
```

## Writing Custom Skills

Create a JSON file in `.lord/skills/` (workspace) or `~/.lord-ide/skills/` (global):

```json
{
  "id": "my-skill",
  "name": "My Skill",
  "description": "One sentence describing what this skill does.",
  "prompt": "The full system prompt for this skill. Be specific.\nDescribe the exact output format you want.\nInclude examples if helpful.",
  "tags": ["tag1", "tag2"],
  "author": "you",
  "version": "1.0.0",
  "shortcut": "/my-skill"
}
```

Skills are loaded in this priority order (later overrides earlier):
1. Built-in skills (`packages/extensions/skills/`)
2. User global (`~/.lord-ide/skills/`)
3. Workspace local (`.lord/skills/`)
