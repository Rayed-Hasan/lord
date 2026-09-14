#!/usr/bin/env node
// LORD IDE — `lord` CLI entrypoint

import { LordCLI } from '../index.js';
import { printHelp } from '../commands/index.js';

const args = process.argv.slice(2);
const command = args[0];
const rest = args.slice(1);
const cli = new LordCLI();

async function main(): Promise<void> {
  switch (command) {
    case 'ask': {
      const agentFlag = rest.indexOf('--agent');
      let agentType: 'architect' | 'code' | 'test' | 'devops' | 'research' = 'code';
      let promptArgs = rest;
      if (agentFlag >= 0) {
        const type = rest[agentFlag + 1];
        if (type && ['architect', 'code', 'test', 'devops', 'research'].includes(type)) {
          agentType = type as typeof agentType;
        }
        promptArgs = [...rest.slice(0, agentFlag), ...rest.slice(agentFlag + 2)];
      }
      const prompt = promptArgs.join(' ').trim();
      if (!prompt) {
        console.error('Usage: lord ask "<prompt>" [--agent <type>]');
        process.exit(1);
      }
      await cli.runPrompt(prompt, agentType);
      break;
    }

    case 'chat':
      await cli.runInteractive();
      break;

    case 'claw':
      process.exit(cli.runClaw(rest));
      break;

    case 'skills': {
      const { AgentRuntime } = await import('@lord/agent-runtime');
      const runtime = new AgentRuntime();
      for (const s of runtime.getSkills()) {
        console.log(`  /${s.id.padEnd(28)} ${s.description.slice(0, 80)}`);
      }
      console.log(`\n${runtime.getSkills().length} skills available.`);
      break;
    }

    case 'apis': {
      const { AgentRuntime } = await import('@lord/agent-runtime');
      const runtime = new AgentRuntime();
      const query = rest.join(' ');
      const results = runtime.searchPublicApis(query).slice(0, 20);
      if (results.length === 0) {
        console.log(`No APIs match "${query}".`);
      } else {
        for (const a of results) {
          console.log(`  ${a.name.padEnd(30)} [${a.category}] ${a.description.slice(0, 70)}`);
          console.log(`  ${' '.padEnd(30)} ${a.link}`);
        }
        console.log(`\n${results.length} shown · search across ${runtime.publicApis.count} APIs.`);
      }
      break;
    }

    case 'mcp': {
      const { AgentRuntime } = await import('@lord/agent-runtime');
      const runtime = new AgentRuntime();
      const sub = rest[0] ?? 'list';
      if (sub === 'list') {
        const status = runtime.mcpHub.getStatus();
        for (const s of status) {
          const env = s.zeroConfig ? '' : '  (needs env)';
          console.log(`  ${s.id.padEnd(20)} [${s.category.padEnd(12)}] ${s.description.slice(0, 60)}${env}`);
        }
        console.log(`\n${status.length} MCP servers in the LORD catalog.`);
      } else if (sub === 'start' && rest[1]) {
        try {
          const st = await runtime.mcpHub.start(rest[1]);
          console.log(`Started ${st.id} (pid ${st.pid ?? 'n/a'}).`);
        } catch (err) {
          console.error(`Failed to start ${rest[1]}: ${err instanceof Error ? err.message : err}`);
          process.exit(1);
        }
      } else if (sub === 'stop' && rest[1]) {
        await runtime.mcpHub.stop(rest[1]);
        console.log(`Stopped ${rest[1]}.`);
      } else {
        console.error('Usage: lord mcp list | lord mcp start <id> | lord mcp stop <id>');
        process.exit(1);
      }
      await runtime.dispose();
      break;
    }

    case 'test': {
      const { PlaywrightRunner, TestcontainersRunner } = await import('@lord/testing');
      const file = rest[0];
      if (!file) {
        console.error('Usage: lord test <spec-file>  (uses Playwright for .spec.ts files)');
        process.exit(1);
      }
      if (file.includes('.spec.') || file.includes('playwright')) {
        const result = await new PlaywrightRunner().runTest(file);
        console.log(`Playwright: ${result.passed} passed, ${result.failed} failed (${result.duration}ms)`);
        process.exit(result.failed > 0 ? 1 : 0);
      } else {
        const result = await new TestcontainersRunner().runNodeContainerTest(file);
        console.log(`Testcontainers: ${result.passed} passed, ${result.failed} failed (${result.duration}ms)`);
        process.exit(result.failed > 0 ? 1 : 0);
      }
      break;
    }

    case 'help':
    case '--help':
    case '-h':
    case undefined:
      printHelp();
      break;

    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      process.exit(1);
  }
}

main().catch((err) => {
  console.error('[LORD] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
