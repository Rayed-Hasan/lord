// LORD IDE — Playwright configuration for the testing package's own e2e tests

import { lordPlaywrightConfig } from './src/playwright/lord-test.js';

export default lordPlaywrightConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: process.env['BASE_URL'] ?? 'http://localhost:3000',
  },
});
