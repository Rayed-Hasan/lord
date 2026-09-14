# Agents in LORD

## Built-in agents

Every LORD install ships with five specialized agents. Each has a tuned
system prompt, its own color/icon in the sidebar, and independent sessions —
run multiple agents side-by-side and switch without losing context.

| Agent | Strengths | Sidebar icon |
|---|---|---|
| **Architect** | System design, specs, trade-off analysis, implementation plans | 🏛 Layers |
| **Code** | Write, refactor, debug, explain — in any language | ⚡ Code2 |
| **Test** | Playwright flows, Testcontainers setups, coverage analysis | 🧪 FlaskConical |
| **DevOps** | Docker, K8s, CI/CD pipelines, cloud infra-as-code | 🚀 Server |
| **Research** | Web search, API registry lookups, docs retrieval with citations | 🌐 Globe |

## Skills

Skills are structured engineering workflows (from the agent-skills library)
that get injected into the agent's context when invoked. Type `/` in the
agent sidebar to see all of them:

- `/spec` — write a PRD before coding
- `/build` — compile and fix build errors
- `/review` — five-axis code review
- `/ship` — commit, test, PR in one shot
- `/security` — OWASP-style security audit
- `/webperf` — Core Web Vitals audit
- …and 27 more: TDD, debugging, simplification, documentation, CI/CD,
  observability, deprecation, constraint-driven development, etc.

## Sessions

- Sessions are independent per agent — create as many as you need.
- Session history persists per workspace (`~/.lord-ide/`).
- The sidebar keeps sessions in tabs; pin a session to keep it while closing others.

## BYOA — Bring Your Own Agent

Paste an API key in **Settings → Providers** and you're running your own model:

| Provider | Key needed | Notes |
|---|---|---|
| LORD Free | no | Hosted free tier with offline fallback |
| Anthropic | `sk-ant-…` | Claude 3.5/3.7 family |
| OpenAI | `sk-…` | GPT-4o/o-series |
| Google Gemini | key | via OpenAI-compatible endpoint |
| Groq | `gsk_…` | Ultra-fast open models |
| Mistral | key | Mistral Large, Codestral |
| Cohere | key | Command family |
| Ollama | no | 100% local — nothing leaves your machine |
| OpenAI-compatible | optional | LM Studio, vLLM, llama.cpp, anything |

Provider configs live in `~/.lord-ide/config.json`. The runtime validates
keys lazily — a broken key degrades to LORD Free with an inline note rather
than breaking your session.

## The `claw` terminal agent

Type `claw "<request>"` in the integrated terminal. claw is the Rust harness
from [claw-code](https://github.com/ultraworkers/claw-code), bundled with LORD.
It speaks the same provider set and supports skills, `@file` context and
sessions. If the native binary isn't installed, LORD's built-in code agent
answers instead — the command always works.
