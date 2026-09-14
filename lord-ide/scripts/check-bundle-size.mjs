#!/usr/bin/env node
// LORD IDE — Bundle size check script (used in CI)

import { statSync, readdirSync } from 'fs';
import { join } from 'path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const PACKAGES_DIR = join(ROOT, 'packages');

const LIMITS_KB = {
  '@lord/core': 50,
  '@lord/agent-runtime': 200,
  '@lord/mcp-hub': 150,
  '@lord/cli': 100,
  '@lord/testing': 200,
  '@lord/ui': 100,
  '@lord/public-apis': 50,
};

let failed = false;

for (const [pkg, limitKB] of Object.entries(LIMITS_KB)) {
  const name = pkg.replace('@lord/', '');
  const distDir = join(PACKAGES_DIR, name, 'dist');

  try {
    const files = readdirSync(distDir, { recursive: true });
    let totalBytes = 0;

    for (const file of files) {
      if (typeof file !== 'string') continue;
      if (!file.endsWith('.js')) continue;
      try {
        totalBytes += statSync(join(distDir, file)).size;
      } catch { /* skip */ }
    }

    const sizeKB = Math.round(totalBytes / 1024);
    const status = sizeKB <= limitKB ? '✓' : '✗';
    console.log(`${status} ${pkg}: ${sizeKB} KB (limit: ${limitKB} KB)`);

    if (sizeKB > limitKB) failed = true;
  } catch {
    console.log(`  ${pkg}: dist not found (skipping)`);
  }
}

if (failed) {
  console.error('\nBundle size limit exceeded. Optimize before merging.');
  process.exit(1);
} else {
  console.log('\nAll bundle sizes within limits.');
}
