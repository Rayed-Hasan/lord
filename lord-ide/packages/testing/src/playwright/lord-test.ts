// LORD IDE — Extended Playwright test fixtures
// Extends the base Playwright `test` with LORD-specific helpers

import { test as base, expect, type Page, type BrowserContext } from '@playwright/test';

export interface LordFixtures {
  /** Page with automatic screenshot on failure */
  page: Page;
  /** Browser context with pre-configured storage state */
  authedContext: BrowserContext;
  /** Take a labelled screenshot for the Playwright trace viewer */
  takeScreenshot: (label: string) => Promise<void>;
  /** Wait for network to go idle with a configurable timeout */
  waitForNetworkIdle: (timeout?: number) => Promise<void>;
}

/** LORD-extended Playwright test */
export const test = base.extend<LordFixtures>({
  // Screenshot helper
  takeScreenshot: async ({ page }: { page: Page }, use: (fn: (label: string) => Promise<void>) => Promise<void>) => {
    const screenshotFn = async (label: string): Promise<void> => {
      const safeName = label.replace(/[^a-z0-9-]/gi, '_').toLowerCase();
      await page.screenshot({
        path: `test-results/screenshots/${safeName}-${Date.now()}.png`,
        fullPage: false,
      });
    };
    await use(screenshotFn);
  },

  // Network idle helper
  waitForNetworkIdle: async ({ page }: { page: Page }, use: (fn: (timeout?: number) => Promise<void>) => Promise<void>) => {
    const waitFn = async (timeout = 5000): Promise<void> => {
      await page.waitForLoadState('networkidle', { timeout });
    };
    await use(waitFn);
  },

  // Authed context placeholder — override in specific test suites
  authedContext: async ({ browser }: { browser: import('@playwright/test').Browser }, use: (ctx: BrowserContext) => Promise<void>) => {
    const context = await browser.newContext();
    await use(context);
    await context.close();
  },
});

export { expect };
export { type Page, type BrowserContext };

/**
 * LORD Playwright configuration helper.
 * Use in playwright.config.ts to get sensible defaults.
 */
export function lordPlaywrightConfig(overrides?: Record<string, unknown>): Record<string, unknown> {
  const base: Record<string, unknown> = {
    testDir: './tests/e2e',
    timeout: 30_000,
    retries: process.env['CI'] ? 2 : 0,
    ...(process.env['CI'] ? { workers: 2 } : {}),
    reporter: [
      ['list'],
      ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ],
    use: {
      trace: 'on-first-retry',
      screenshot: 'only-on-failure',
      video: 'retain-on-failure',
      baseURL: process.env['BASE_URL'] ?? 'http://localhost:3000',
      viewport: { width: 1280, height: 720 },
    },
    projects: [
      { name: 'chromium', use: { browserName: 'chromium' } },
      { name: 'firefox', use: { browserName: 'firefox' } },
      { name: 'webkit', use: { browserName: 'webkit' } },
    ],
  };
  const overrideUse = (overrides as { use?: Record<string, unknown> } | undefined)?.use;
  if (overrideUse && typeof base.use === 'object' && base.use !== null) {
    base.use = { ...(base.use as Record<string, unknown>), ...overrideUse };
  }
  return { ...base, ...overrides };
}
