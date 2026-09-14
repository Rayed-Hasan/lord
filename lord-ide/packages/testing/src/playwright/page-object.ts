// LORD IDE — Page Object Model base class for Playwright

import type { Page, Locator } from '@playwright/test';

/**
 * Base class for all page objects.
 * Encourages consistent, maintainable Playwright test structure.
 *
 * Usage:
 *   class LoginPage extends LordPageObject {
 *     readonly emailInput = this.page.getByLabel('Email');
 *     readonly passwordInput = this.page.getByLabel('Password');
 *     readonly submitBtn = this.page.getByRole('button', { name: 'Sign in' });
 *
 *     async login(email: string, password: string) {
 *       await this.emailInput.fill(email);
 *       await this.passwordInput.fill(password);
 *       await this.submitBtn.click();
 *       await this.waitForNavigation();
 *     }
 *   }
 */
export abstract class LordPageObject {
  constructor(protected readonly page: Page) {}

  /** Navigate to the page */
  async goto(path = '/'): Promise<void> {
    await this.page.goto(path);
    await this.waitForReady();
  }

  /** Wait for the page to be ready (override in subclasses) */
  async waitForReady(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
  }

  /** Wait for navigation to complete */
  async waitForNavigation(): Promise<void> {
    await this.page.waitForLoadState('networkidle');
  }

  /** Get a locator by test ID */
  getByTestId(testId: string): Locator {
    return this.page.getByTestId(testId);
  }

  /** Take a screenshot with a label */
  async screenshot(label: string): Promise<void> {
    await this.page.screenshot({
      path: `test-results/${label}-${Date.now()}.png`,
    });
  }

  /** Assert the current URL matches a pattern */
  async assertUrl(pattern: string | RegExp): Promise<void> {
    const { expect } = await import('@playwright/test');
    await expect(this.page).toHaveURL(pattern);
  }

  /** Assert page title */
  async assertTitle(title: string | RegExp): Promise<void> {
    const { expect } = await import('@playwright/test');
    await expect(this.page).toHaveTitle(title);
  }
}
