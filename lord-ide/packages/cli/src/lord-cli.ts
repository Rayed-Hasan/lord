// LORD IDE — `lord` CLI
// The primary command-line tool for LORD IDE

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { LordConfigManager, LORD_VERSION, LORD_WEBSITE } from '@lord/core';
import { ClawAgent } from './claw-agent.js';
import { registerAgentCommands } from './commands/agent.js';
import { registerMCPCommands } from './commands/mcp.js';
import { registerProjectCommands } from './commands/project.js';

const LOGO = `
${chalk.hex('#c8a97e').bold('██╗      ██████╗ ██████╗ ██████╗')}
${chalk.hex('#c8a97e').bold('██║     ██╔═══██╗██╔══██╗██╔══██╗')}
${chalk.hex('#c8a97e').bold('██║     ██║   ██║██████╔╝██║  ██║')}
${chalk.hex('#c8a97e').bold('██║     ██║   ██║██╔══██╗██║  ██║')}
${chalk.hex('#c8a97e').bold('███████╗╚██████╔╝██║  ██║██████╔╝')}
${chalk.hex('#c8a97e').bold('╚══════╝ ╚═════╝ ╚═╝  ╚═╝╚═════╝')}
${chalk.dim(`v${LORD_VERSION} — Layer of Orchestrated Rational Development`)}
${chalk.dim(LORD_WEBSITE)}
`;

export class LordCLI {
  private program: Command;
  private configManager: LordConfigManager;
  private clawAgent: ClawAgent;

  constructor() {
    this.configManager = new LordConfigManager();
    this.clawAgent = new ClawAgent(this.configManager);
    this.program = new Command();
    this.setup();
  }

  private setup(): void {
    this.program
      .name('lord')
      .description('LORD IDE CLI — agent-powered developer tooling')
      .version(LORD_VERSION, '-v, --version')
      .addHelpText('before', LOGO);

    // ── `lord claw <prompt>` — quick agent prompt ───────────────────────────
    this.program
      .command('claw [prompt...]')
      .description('Run a claw CLI agent prompt')
      .option('-m, --model <model>', 'AI model to use')
      .option('-p, --provider <provider>', 'AI provider to use')
      .option('--dir <path>', 'Working directory')
      .action(async (promptArgs: string[], opts: { model?: string; provider?: string; dir?: string }) => {
        const prompt = promptArgs.join(' ');

        if (!prompt) {
          // Interactive mode
          const interactiveOpts: import('./claw-agent.js').ClawOptions = {};
          if (opts.dir !== undefined) interactiveOpts.workingDir = opts.dir;
          const proc = await this.clawAgent.startInteractive(interactiveOpts);
          if (!proc) {
            console.log(chalk.yellow('ℹ Starting LORD Node.js agent (claw binary not found)'));
            console.log(chalk.dim('Install claw: https://lordide.dev/download'));
          }
          return;
        }

        const spinner = ora({ text: chalk.dim('Thinking…'), color: 'yellow' }).start();
        const promptOpts: import('./claw-agent.js').ClawOptions = {};
        if (opts.dir !== undefined) promptOpts.workingDir = opts.dir;
        if (opts.model !== undefined) promptOpts.model = opts.model;
        if (opts.provider !== undefined) promptOpts.provider = opts.provider;
        const result = await this.clawAgent.prompt(prompt, promptOpts);
        spinner.stop();
        console.log(result.output);
      });

    // ── `lord doctor` — health check ────────────────────────────────────────
    this.program
      .command('doctor')
      .description('Check LORD IDE and claw agent health')
      .action(async () => {
        console.log(LOGO);
        const spinner = ora('Running diagnostics…').start();

        const clawStatus = await this.clawAgent.isAvailable();
        spinner.stop();

        const ok = chalk.green('✓');
        const warn = chalk.yellow('⚠');

        console.log(`${clawStatus ? ok : warn} claw binary: ${clawStatus ? chalk.green('found') : chalk.yellow('not found')}`);

        const config = this.configManager.get();
        const hasKey = config.providers.some((p) => p.provider !== 'lord-free' && p.apiKey);
        console.log(`${hasKey ? ok : warn} API key: ${hasKey ? chalk.green('configured') : chalk.yellow('using LORD Free')}`);
        console.log(`${ok} Config: ${chalk.dim('~/.lord-ide/config.json')}`);
        console.log(`${ok} Version: ${chalk.dim(LORD_VERSION)}`);

        if (!clawStatus) {
          console.log(`\n${chalk.dim('Install claw:')}`);
          console.log(chalk.cyan('  https://lordide.dev/download'));
        }
      });

    // ── `lord status` — quick status ─────────────────────────────────────────
    this.program
      .command('status')
      .description('Show current configuration and provider status')
      .action(() => {
        const config = this.configManager.get();
        console.log(chalk.bold('\nLORD IDE Status'));
        console.log('─'.repeat(40));
        console.log(`Default provider: ${chalk.cyan(config.defaultProvider)}`);
        console.log(`Configured providers: ${config.providers.map((p) => chalk.cyan(p.provider)).join(', ')}`);
        console.log(`MCP servers: ${config.mcpServers.filter((s) => s.enabled).length} enabled`);
        console.log(`Theme: ${config.theme}`);
      });

    // ── Sub-command groups ───────────────────────────────────────────────────
    registerAgentCommands(this.program, this.configManager, this.clawAgent);
    registerMCPCommands(this.program, this.configManager);
    registerProjectCommands(this.program, this.configManager);
  }

  run(argv?: string[]): void {
    this.program.parse(argv ?? process.argv);
  }
}
