#!/usr/bin/env node
// LORD IDE — Build script for the claw CLI agent (Rust binary)

import { execSync } from 'child_process';
import { existsSync, mkdirSync, copyFileSync } from 'fs';
import { join } from 'path';
import { platform } from 'os';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/\/$/, '');
// Prefer claw-src/ (a fresh clone), fall back to the vendored workspace
const CLAW_SRC_CANDIDATES = [join(ROOT, 'claw-src', 'rust'), join(ROOT, 'vendor', 'claw-code', 'rust')];
const CLAW_SRC = CLAW_SRC_CANDIDATES.find((dir) => existsSync(dir)) ?? CLAW_SRC_CANDIDATES[0];
const CLAW_BIN_DIR = join(ROOT, 'claw-bin');

const IS_WIN = platform() === 'win32';
const BIN_NAME = IS_WIN ? 'claw.exe' : 'claw';

console.log('🦀 Building claw CLI agent (Rust)...');

// Check Rust is installed
try {
  execSync('cargo --version', { stdio: 'pipe' });
} catch {
  console.error('✗ Rust/Cargo not found. Install from https://rustup.rs/');
  process.exit(1);
}

if (!existsSync(CLAW_SRC)) {
  console.warn(`⚠  claw-code workspace not found (tried claw-src/ and vendor/claw-code/)`);
  console.warn('   Clone https://github.com/ultraworkers/claw-code into claw-src/ or vendor/claw-code/.');
  process.exit(0);
}

// Build
try {
  execSync('cargo build --release --workspace', {
    cwd: CLAW_SRC,
    stdio: 'inherit',
  });
} catch {
  console.error('✗ Cargo build failed.');
  process.exit(1);
}

// Copy binary to claw-bin/ and apps/desktop/resources/bin/
mkdirSync(CLAW_BIN_DIR, { recursive: true });
const DESKTOP_BIN_DIR = join(ROOT, 'apps', 'desktop', 'resources', 'bin');
mkdirSync(DESKTOP_BIN_DIR, { recursive: true });
const srcBin = join(CLAW_SRC, 'target', 'release', BIN_NAME);
const dstBin = join(CLAW_BIN_DIR, BIN_NAME);
const dstDesktopBin = join(DESKTOP_BIN_DIR, BIN_NAME);

if (existsSync(srcBin)) {
  copyFileSync(srcBin, dstBin);
  copyFileSync(srcBin, dstDesktopBin);
  console.log(`✓ claw binary copied to ${dstBin} and ${dstDesktopBin}`);
} else {
  console.error(`✗ Binary not found at ${srcBin}`);
  process.exit(1);
}
