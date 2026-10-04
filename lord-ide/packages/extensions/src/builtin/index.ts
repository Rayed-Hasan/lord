// LORD IDE — Built-in Official Plugins (Phase 7.5)
// The bundled plugins seeded on startup: Browser Use, Document Skills,
// Skill Creator, and LORD Guide. Seeding honors the lifecycle's
// do-not-resurrect rule: a builtin the user uninstalled stays uninstalled
// across restarts until explicitly restored from the marketplace.
// ZCode bundled plugins seeded on startup inspired.

import type { PluginManifest } from '../manifest/index.js';
import type { PluginLifecycle } from '../lifecycle/index.js';

export const BUILTIN_PLUGINS: PluginManifest[] = [
  {
    id: 'lord.browser-use',
    name: 'Browser Use',
    version: '1.0.0',
    description: 'Autonomous browser agent: navigate, interact, and verify web applications with self-healing selectors.',
    author: 'LORD IDE Team',
    license: 'MIT',
    engine: '>=0.1.0',
    contributes: {
      skills: [
        { id: 'browser-test', name: 'Browser Test' },
        { id: 'browser-scrape', name: 'Browser Scrape' },
      ],
      commands: [
        {
          name: 'browse',
          prompt: 'Use the browser agent to complete the following task and report what happened: ',
          description: 'Drive the browser agent through a web flow',
        },
      ],
      mcpServers: [
        { id: 'browser-use', command: 'npx', args: ['-y', '@lord/browser-use-mcp'], category: 'browser' },
      ],
    },
    userConfig: [
      { key: 'start_url', label: 'Start URL', type: 'string', default: 'https://example.com', description: 'Default URL for new browsing sessions' },
    ],
  },
  {
    id: 'lord.document-skills',
    name: 'Document Skills',
    version: '1.0.0',
    description: 'Read, write, and transform documents: PDF, DOCX, Markdown, and spreadsheets as agent skills.',
    author: 'LORD IDE Team',
    license: 'MIT',
    engine: '>=0.1.0',
    contributes: {
      skills: [
        { id: 'doc-pdf', name: 'PDF Skill' },
        { id: 'doc-markdown', name: 'Markdown Skill' },
        { id: 'doc-spreadsheet', name: 'Spreadsheet Skill' },
      ],
      commands: [
        {
          name: 'doc',
          prompt: 'Perform this document operation: ',
          description: 'Run a document skill',
        },
      ],
    },
    userConfig: [
      { key: 'output_dir', label: 'Output directory', type: 'path', default: './docs', required: false },
    ],
  },
  {
    id: 'lord.skill-creator',
    name: 'Skill Creator',
    version: '1.0.0',
    description: 'Author new agent skills from natural language: scaffolds SKILL.md structure, frontmatter, and examples.',
    author: 'LORD IDE Team',
    license: 'MIT',
    engine: '>=0.1.0',
    contributes: {
      skills: [{ id: 'create-skill', name: 'Create Skill' }],
      commands: [
        {
          name: 'skill',
          prompt: 'Create or improve an agent skill with the following specification: ',
          description: 'Scaffold a new agent skill',
        },
      ],
    },
  },
  {
    id: 'lord.guide',
    name: 'LORD Guide',
    version: '1.0.0',
    description: 'Interactive guide for LORD IDE itself: shortcuts, agents, plugins, and workflow documentation.',
    author: 'LORD IDE Team',
    license: 'MIT',
    engine: '>=0.1.0',
    homepage: 'https://lordide.dev/docs',
    contributes: {
      skills: [{ id: 'lord-help', name: 'LORD Help' }],
      commands: [
        {
          name: 'guide',
          prompt: 'Answer using the LORD IDE documentation: ',
          description: 'Ask the built-in LORD guide',
        },
      ],
    },
  },
];

export function getBuiltin(id: string): PluginManifest | undefined {
  return BUILTIN_PLUGINS.find((p) => p.id === id);
}

/**
 * Seed all builtins into the lifecycle. Plugins the user previously
 * uninstalled are skipped (returns only the newly/already-seeded records).
 */
export function seedBuiltinPlugins(lifecycle: PluginLifecycle): string[] {
  const seeded: string[] = [];
  for (const manifest of BUILTIN_PLUGINS) {
    const record = lifecycle.seedBuiltin({ id: manifest.id, version: manifest.version });
    if (record) seeded.push(record.id);
  }
  return seeded;
}
