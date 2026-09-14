// LORD IDE CLI — `lord project` commands

import type { Command } from 'commander';
import chalk from 'chalk';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import type { LordConfigManager } from '@lord/core';

const LORD_CONFIG_TEMPLATE = {
  version: '1',
  agents: {
    default: 'code',
    autoContext: true,
  },
  mcp: {
    servers: [],
  },
  skills: {
    directory: '.lord/skills',
  },
};

export function registerProjectCommands(
  program: Command,
  _configManager: LordConfigManager,
): void {
  const project = program
    .command('project')
    .description('Initialize and manage LORD IDE in a project');

  // lord project init
  project
    .command('init')
    .description('Initialize LORD IDE config in the current project')
    .option('--force', 'Overwrite existing config')
    .action((opts: { force?: boolean }) => {
      const configPath = join(process.cwd(), '.lord', 'config.json');
      const skillsDir = join(process.cwd(), '.lord', 'skills');

      if (existsSync(configPath) && !opts.force) {
        console.log(chalk.yellow('⚠ .lord/config.json already exists. Use --force to overwrite.'));
        return;
      }

      mkdirSync(join(process.cwd(), '.lord'), { recursive: true });
      mkdirSync(skillsDir, { recursive: true });

      writeFileSync(configPath, JSON.stringify(LORD_CONFIG_TEMPLATE, null, 2));

      // Write a sample custom skill
      const sampleSkill = {
        id: 'my-skill',
        name: 'My Custom Skill',
        description: 'A custom skill for this project',
        prompt: 'Describe what this skill should do when invoked.',
        tags: ['custom'],
        version: '1.0.0',
      };
      writeFileSync(
        join(skillsDir, 'my-skill.json'),
        JSON.stringify(sampleSkill, null, 2),
      );

      console.log(chalk.green('✓ LORD IDE initialized'));
      console.log(`  ${chalk.dim('.lord/config.json')} — project configuration`);
      console.log(`  ${chalk.dim('.lord/skills/')}     — custom agent skills`);
      console.log(`\n  Open the IDE: ${chalk.cyan('lord open')}`);
    });

  // lord project info
  project
    .command('info')
    .description('Show project-level LORD IDE configuration')
    .action(() => {
      const configPath = join(process.cwd(), '.lord', 'config.json');
      if (!existsSync(configPath)) {
        console.log(chalk.dim('No .lord/config.json found. Run `lord project init` to set up.'));
        return;
      }
      console.log(chalk.bold('\nProject LORD Config'));
      console.log('─'.repeat(40));
      console.log(chalk.dim(configPath));
    });
}
