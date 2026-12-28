#!/usr/bin/env node
// LORD IDE — Cross-platform release packaging script

import { execSync } from 'child_process';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { parseArgs } from 'util';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DESKTOP_DIR = resolve(ROOT, 'apps/desktop');

const { values } = parseArgs({
  options: {
    platform: { type: 'string' },
    publish: { type: 'boolean', default: false },
    skipRenderer: { type: 'boolean', default: false },
  },
});

const platform = values.platform ?? process.platform;
const publish = values.publish;

console.log(`📦 Building LORD IDE desktop for: ${platform}`);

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
  if (!values.skipRenderer) {
    execSync('node scripts/build-desktop.mjs', { cwd: ROOT, stdio: 'inherit' });
  }
  execSync(cmd, { cwd: DESKTOP_DIR, stdio: 'inherit' });
  console.log(`✓ Build complete. Output in apps/desktop/release/`);
} catch {
  console.error('✗ Build failed.');
  process.exit(1);
}
