import { test } from 'node:test';
import assert from 'node:assert/strict';

test('package metadata is valid', async () => {
  const pkg = JSON.parse(await import('node:fs/promises').then((fs) => fs.readFile(new URL('../package.json', import.meta.url), 'utf8')));
  assert.equal(pkg.name, 'lord-api');
});
