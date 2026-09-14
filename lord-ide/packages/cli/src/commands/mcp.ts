// LORD IDE CLI — `lord mcp` commands

import type { Command } from 'commander';
import chalk from 'chalk';
import type { LordConfigManager } from '@lord/core';

export function registerMCPCommands(
  program: Command,
  configManager: LordConfigManager,
): void {
  const mcp = program
    .command('mcp')
    .description('Manage MCP server connections');

  // lord mcp list
  mcp
    .command('list')
    .description('List all MCP servers and their status')
    .action(() => {
      const config = configManager.get();
      console.log(chalk.bold('\nMCP Servers'));
      console.log('─'.repeat(60));

      if (config.mcpServers.length === 0) {
        console.log(chalk.dim('  No custom servers. Default servers are auto-configured.'));
        console.log(chalk.dim('  Run `lord mcp add` to add a custom server.'));
        return;
      }

      for (const s of config.mcpServers) {
        const status = s.enabled ? chalk.green('enabled') : chalk.dim('disabled');
        console.log(`  ${s.enabled ? chalk.green('●') : chalk.dim('○')} ${chalk.cyan(s.id.padEnd(25))} ${status}`);
        console.log(`    ${chalk.dim(`${s.command} ${(s.args ?? []).join(' ')}`)}`);
      }
    });

  // lord mcp registry
  mcp
    .command('registry')
    .description('Browse all available MCP server integrations')
    .option('-c, --category <category>', 'Filter by category')
    .action((opts: { category?: string }) => {
      console.log(chalk.bold('\nLORD MCP Registry'));
      console.log('─'.repeat(60));

      const categories: Record<string, string[]> = {
        'Filesystem & Git': ['lord-filesystem', 'lord-git', 'lord-github', 'lord-gitlab'],
        'Databases': ['lord-postgres', 'lord-sqlite', 'lord-redis', 'lord-mongodb'],
        'Cloud': ['lord-aws', 'lord-gcp'],
        'Browser': ['lord-playwright', 'lord-puppeteer'],
        'Search': ['lord-brave-search', 'lord-tavily'],
        'Communication': ['lord-slack'],
        'Dev Tools': ['lord-memory', 'lord-fetch', 'lord-sequential-thinking'],
      };

      for (const [cat, ids] of Object.entries(categories)) {
        if (opts.category && !cat.toLowerCase().includes(opts.category.toLowerCase())) continue;
        console.log(`\n  ${chalk.bold(cat)}`);
        for (const id of ids) {
          console.log(`    ${chalk.cyan(id)}`);
        }
      }

      console.log(chalk.dim('\n  Configure via: Settings → MCP Hub in the IDE'));
      console.log(chalk.dim('  Or edit: ~/.lord-ide/config.json'));
    });
}
