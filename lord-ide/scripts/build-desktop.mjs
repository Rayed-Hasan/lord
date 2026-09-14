// LORD IDE — build-desktop.mjs
// Prepares the desktop app for local `electron .` runs:
//   1. Compiles main + preload TypeScript
//   2. Copies the built web renderer into apps/desktop/renderer
//
// Usage: node scripts/build-desktop.mjs

import { spawnSync } from 'child_process';
import { cpSync, mkdirSync, existsSync } from 'fs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DESKTOP = join(ROOT, 'apps/desktop');
const WEB = join(ROOT, 'apps/web');

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', ...opts });
  if (r.status !== 0) {
    console.error(`[LORD desktop] ${cmd} failed`);
    process.exit(r.status ?? 1);
  }
}

console.log('[LORD desktop] Compiling main + preload...');
run('npx', ['tsc'], { cwd: DESKTOP });

const rendererOut = join(DESKTOP, 'renderer');
if (existsSync(join(WEB, '.next'))) {
  console.log('[LORD desktop] Bundling web renderer (static export)...');
  mkdirSync(rendererOut, { recursive: true });
  cpSync(join(WEB, '.next'), join(rendererOut, '.next'), { recursive: true });
  cpSync(join(WEB, 'public'), join(rendererOut, 'public'), { recursive: true });
  cpSync(join(WEB, 'package.json'), join(rendererOut, 'package.json'));
  console.log('[LORD desktop] Renderer bundled. Run with: pnpm dev:desktop');
} else {
  console.log('[LORD desktop] No .next build found — run `pnpm build:web` first for a full bundle.');
  console.log('[LORD desktop] (dev mode loads http://localhost:3000 directly.)');
}
