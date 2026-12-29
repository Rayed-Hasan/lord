import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const ideRoot = resolve(scriptDir, '..', '..', '..');
const desktopRoot = resolve(scriptDir, '..');
const requestedPlatform = process.argv.find((arg) => arg.startsWith('--platform='))?.split('=')[1];

if (requestedPlatform && requestedPlatform !== process.platform) {
  throw new Error(
    `The GPUI editor currently builds for the host OS only (${process.platform}); cannot package for ${requestedPlatform}.`,
  );
}

const executable = process.platform === 'win32' ? 'lord-native-editor.exe' : 'lord-native-editor';
const manifest = join(ideRoot, 'native', 'lord-zed-core', 'Cargo.toml');
const build = spawnSync(
  'cargo',
  ['build', '--release', '--manifest-path', manifest, '--bin', 'lord-native-editor'],
  { cwd: ideRoot, stdio: 'inherit' },
);

if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const targetDir =
  process.env['CARGO_TARGET_DIR']
    ? resolve(ideRoot, process.env['CARGO_TARGET_DIR'])
    : join(ideRoot, 'native', 'lord-zed-core', 'target');
const binary = join(targetDir, 'release', executable);
if (!existsSync(binary)) {
  throw new Error(`Cargo succeeded but the native editor binary was not found: ${binary}`);
}

const binDir = join(desktopRoot, 'resources', 'bin');
mkdirSync(binDir, { recursive: true });
copyFileSync(binary, join(binDir, executable));
console.log(`Copied native editor to ${join(binDir, executable)}`);
