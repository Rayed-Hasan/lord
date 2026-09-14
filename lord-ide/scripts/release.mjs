#!/usr/bin/env node
// LORD IDE — Cross-platform release packaging script

import { execSync } from 'child_process';
import { parseArgs } from 'util';

const { values } = parseArgs({
  options: {
    platform: { type: 'string' },
    publish: { type: 'boolean', default: false },
  },
});

const platform = values.platform ?? process.platform;
const publish = values.publish;

console.log(`📦 Building LORD IDE desktop for: ${platform}`);

const cwd = new URL('../apps/desktop', import.meta.url).pathname.replace(/\/$/, '');

const envMap = {
  win32: 'pnpm package:win',
  darwin: 'pnpm package:mac',
  linux: 'pnpm package:linux',
};

const cmd = envMap[platform];
if (!cmd) {
  console.error(`Unknown platform: ${platform}. Use win32, darwin, or linux.`);
  process.exit(1);
}

if (publish) {
  process.env['GH_TOKEN'] = process.env['GH_TOKEN'] ?? '';
}

try {
  execSync(cmd, { cwd, stdio: 'inherit' });
  console.log(`✓ Build complete. Output in apps/desktop/release/`);
} catch {
  console.error('✗ Build failed.');
  process.exit(1);
}
