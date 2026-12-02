// LORD IDE — build-desktop.mjs
// Prepares the desktop app for local `electron .` runs and electron-builder packaging:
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
const webOut = join(WEB, 'out');
const webNext = join(WEB, '.next');

if (existsSync(webOut)) {
  console.log('[LORD desktop] Bundling static web export (apps/web/out)...');
  mkdirSync(rendererOut, { recursive: true });
  cpSync(webOut, rendererOut, { recursive: true });
  console.log('[LORD desktop] Renderer bundled.');
} else if (existsSync(webNext)) {
  console.log('[LORD desktop] Bundling Next.js build (apps/web/.next)...');
  mkdirSync(rendererOut, { recursive: true });
  cpSync(webNext, join(rendererOut, '.next'), { recursive: true });
  if (existsSync(join(WEB, 'public'))) {
    cpSync(join(WEB, 'public'), join(rendererOut, 'public'), { recursive: true });
  }
  if (existsSync(join(webNext, 'static'))) {
    mkdirSync(join(rendererOut, '_next'), { recursive: true });
    cpSync(join(webNext, 'static'), join(rendererOut, '_next', 'static'), { recursive: true });
  }
  const serverIndex = join(webNext, 'server', 'app', 'index.html');
  if (existsSync(serverIndex) && !existsSync(join(rendererOut, 'index.html'))) {
    cpSync(serverIndex, join(rendererOut, 'index.html'));
  }
  cpSync(join(WEB, 'package.json'), join(rendererOut, 'package.json'));
  console.log('[LORD desktop] Renderer bundled. Run with: pnpm dev:desktop');
} else {
  console.log('[LORD desktop] No .next or out build found — run `pnpm build:web` first for a full bundle.');
  console.log('[LORD desktop] (dev mode loads http://localhost:3000 directly.)');
}
