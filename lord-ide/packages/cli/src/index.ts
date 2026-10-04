// LORD IDE — @lord/cli
// The `lord` CLI and the `claw` terminal agent.

import { spawnSync } from 'child_process';
import * as readline from 'readline';
import { AgentRuntime } from '@lord/agent-runtime';
import type { AgentType } from '@lord/core';
import { CLAW_CMD } from '@lord/core';
import { printHelp } from './commands/index.js';

const AGENT_TYPES: AgentType[] = ['architect', 'code', 'test', 'devops', 'research'];

export class LordCLI {
  private runtime: AgentRuntime;
  private agentType: AgentType = 'code';

  constructor() {
    this.runtime = new AgentRuntime();
  }

  /** One-shot: `lord ask "refactor this" --agent code` */
  public async runPrompt(prompt: string, agentType: AgentType = 'code'): Promise<void> {
    console.log(`[LORD] ${agentType} agent, working…`);
    const session = this.runtime.createSession(agentType);
    const response = await this.runtime.sendMessage(session.id, prompt, undefined, (chunk) => {
      if (chunk.delta) process.stdout.write(chunk.delta);
    });
    console.log('\n');
    void response;
  }

  /**
   * Interactive REPL: chat with agents from the terminal.
   * `/agent code` switches agents, `/skills` lists skills, `/exit` quits.
   */
  public async runInteractive(): Promise<void> {
    console.log('─── LORD Interactive Agent ───────────────────────────');
    console.log(`Agents: ${AGENT_TYPES.join(', ')} | Commands: /agent /skills /apis /exit`);
    console.log(`Type a message to chat, or \`${CLAW_CMD} <request>\` for native claw.\n`);

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const session = this.runtime.createSession(this.agentType);

    const ask = () =>
      rl.question(`${this.agentType}> `, (line) => {
        const text = line.trim();
        if (!text) return ask();

        if (text === '/exit' || text === 'exit') {
          rl.close();
          void this.runtime.dispose();
          return;
        }
        if (text.startsWith('/agent ')) {
          const next = text.split(/\s+/)[1] as AgentType | undefined;
          if (next && AGENT_TYPES.includes(next)) {
            this.agentType = next;
            console.log(`Switched to ${next} agent.\n`);
          } else {
            console.log(`Unknown agent. Available: ${AGENT_TYPES.join(', ')}\n`);
          }
          return ask();
        }
        if (text === '/skills') {
          for (const s of this.runtime.getSkills()) console.log(`  /${s.id} — ${s.description}`);
          console.log();
          return ask();
        }
        if (text === '/apis') {
          const apis = this.runtime.searchPublicApis('', undefined).slice(0, 10);
          for (const a of apis) console.log(`  ${a.name} (${a.category}) — ${a.link}`);
          console.log(`  … ${this.runtime.publicApis.count} APIs total. Use /apis <query> to search.\n`);
          return ask();
        }
        if (text.startsWith('/apis ')) {
          for (const a of this.runtime.searchPublicApis(text.slice(6)).slice(0, 10)) {
            console.log(`  ${a.name} (${a.category}) — ${a.link}`);
          }
          console.log();
          return ask();
        }
        if (text.startsWith('/')) {
          // Skill invocation: /build fix the auth module
          const [slash = '', ...rest] = text.split(/\s+/);
          const skill = this.runtime.getSkill(slash.slice(1));
          if (skill) {
            const promptWithSkill = rest.length ? `${skill.prompt}\n\n${rest.join(' ')}` : skill.prompt;
            void this.runtime.sendMessage(session.id, promptWithSkill, { skill: skill.id }, (c) => {
              if (c.delta) process.stdout.write(c.delta);
            }).then(() => {
              console.log('\n');
              ask();
            });
            return;
          }
        }

        void this.runtime.sendMessage(session.id, text, undefined, (c) => {
          if (c.delta) process.stdout.write(c.delta);
        }).then(() => {
          console.log('\n');
          ask();
        });
      });

    ask();
  }

  /**
   * Native claw passthrough: spawns the claw binary built from the
   * claw-code Rust workspace (bundled with the desktop app or on PATH).
   */
  public runClaw(args: string[]): number {
    const exe = process.platform === 'win32' ? 'claw.exe' : 'claw';
    const result = spawnSync(exe, args, { stdio: 'inherit', shell: process.platform === 'win32' });
    if (result.error) {
      console.error(`[LORD] Native claw binary not found (${exe}).`);
      console.error(`       Build it with \`pnpm build:claw\`, or use the built-in LORD agents:`);
      console.error(`       \`lord ask "your prompt" --agent code\``);
      return 127;
    }
    return result.status ?? 0;
  }
}

export * from './commands/index.js';

// Phase 6 — DevOps Command Center
export * from './security/index.js';
export * from './daemon/index.js';
