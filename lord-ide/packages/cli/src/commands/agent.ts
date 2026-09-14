// LORD IDE CLI — `lord agent` commands

import type { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import type { LordConfigManager } from '@lord/core';
import type { ClawAgent } from '../claw-agent.js';

export function registerAgentCommands(
  program: Command,
  configManager: LordConfigManager,
  clawAgent: ClawAgent,
): void {
  const agent = program
    .command('agent')
    .description('Manage and invoke LORD agents');

  // lord agent run <type> <prompt>
  agent
    .command('run <type> <prompt...>')
    .description('Run an agent task: code, architect, test, devops, research')
    .option('-m, --model <model>', 'AI model to use')
    .action(async (type: string, promptArgs: string[], opts: { model?: string }) => {
      const prompt = promptArgs.join(' ');
      const spinner = ora({ text: `${chalk.hex('#c8a97e')(type)} agent thinking…`, color: 'yellow' }).start();

      try {
        // Route to claw with a system-prompt prefix per agent type
        const clawOpts: import('../claw-agent.js').ClawOptions = {};
        if (opts.model !== undefined) clawOpts.model = opts.model;
        const result = await clawAgent.prompt(`[${type.toUpperCase()} AGENT] ${prompt}`, clawOpts);
        spinner.stop();
        console.log(result.output);
      } catch (err) {
        spinner.fail('Agent error');
        console.error(chalk.red(err instanceof Error ? err.message : String(err)));
      }
    });

  // lord agent skill <name>
  agent
    .command('skill <name> [context...]')
    .description('Run a built-in skill: build, review, ship, spec, simplify, security, document, webperf')
    .action(async (name: string, contextArgs: string[], _opts: unknown) => {
      const context = contextArgs.join(' ');
      const spinner = ora({ text: `Running skill: ${chalk.cyan(name)}`, color: 'yellow' }).start();

      try {
        const result = await clawAgent.prompt(`/${name} ${context}`.trim());
        spinner.stop();
        console.log(result.output);
      } catch (err) {
        spinner.fail('Skill failed');
        console.error(chalk.red(err instanceof Error ? err.message : String(err)));
      }
    });

  // lord agent list
  agent
    .command('list')
    .description('List all available agent types and skills')
    .action(() => {
      console.log(chalk.bold('\nAgent Types'));
      console.log('─'.repeat(40));
      const agents = [
        { type: 'code', color: '#7fb0d4', desc: 'Write, refactor, debug code' },
        { type: 'architect', color: '#c8a97e', desc: 'System design and planning' },
        { type: 'test', color: '#4ec994', desc: 'Tests, Playwright, Testcontainers' },
        { type: 'devops', color: '#f97316', desc: 'CI/CD, Docker, cloud infra' },
        { type: 'research', color: '#a78bfa', desc: 'Web search, API docs' },
      ];
      for (const a of agents) {
        console.log(`  ${chalk.hex(a.color)(a.type.padEnd(12))} ${chalk.dim(a.desc)}`);
      }

      console.log(chalk.bold('\nBuilt-in Skills'));
      console.log('─'.repeat(40));
      const skills = ['build', 'review', 'ship', 'spec', 'simplify', 'security', 'document', 'webperf'];
      for (const s of skills) {
        console.log(`  ${chalk.cyan('/' + s)}`);
      }
    });

  // lord agent providers
  agent
    .command('providers')
    .description('List configured AI providers')
    .action(() => {
      const config = configManager.get();
      console.log(chalk.bold('\nConfigured Providers'));
      console.log('─'.repeat(40));
      for (const p of config.providers) {
        const isDefault = p.provider === config.defaultProvider;
        const hasKey = Boolean(p.apiKey);
        console.log(
          `  ${isDefault ? chalk.green('●') : chalk.dim('○')} ${chalk.cyan(p.provider.padEnd(20))} ${chalk.dim(p.model)} ${hasKey ? '' : chalk.yellow('[no key]')}`,
        );
      }
    });
}
