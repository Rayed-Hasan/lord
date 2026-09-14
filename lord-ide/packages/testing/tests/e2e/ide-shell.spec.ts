// LORD IDE — E2E tests for the IDE shell
// Uses the LORD extended Playwright test fixtures

import { test, expect } from '../../src/playwright/lord-test.js';

test.describe('LORD IDE Shell', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('loads and shows the IDE title', async ({ page }) => {
    await expect(page).toHaveTitle(/LORD IDE/);
    await expect(page.getByText('LORD IDE')).toBeVisible();
  });

  test('renders the activity bar', async ({ page }) => {
    const activityBar = page.getByRole('navigation', { name: /activity/i })
      .or(page.locator('[aria-label*="Activity"]'));

    // Activity bar icons should be visible
    await expect(page.getByLabel('Explorer')).toBeVisible();
    await expect(page.getByLabel('Toggle Agent Sidebar')).toBeVisible();
  });

  test('opens the agent sidebar', async ({ page }) => {
    await page.getByLabel('Toggle Agent Sidebar').click();
    await expect(page.getByLabel('Agent Sidebar')).toBeVisible();
  });

  test('agent sidebar shows agent types', async ({ page }) => {
    // Sidebar should be open by default
    const sidebar = page.getByLabel('Agent Sidebar');
    await expect(sidebar).toBeVisible();

    // Code agent badge should be visible
    await expect(sidebar.getByText('Code Agent')).toBeVisible();
  });

  test('can type in the agent input', async ({ page }) => {
    const input = page.getByLabel('Agent message input');
    await input.fill('Hello, agent!');
    await expect(input).toHaveValue('Hello, agent!');
  });

  test('opens the terminal', async ({ page }) => {
    await page.getByLabel('Toggle terminal').click();
    await expect(page.getByLabel('Terminal input')).toBeVisible();
    await expect(page.getByText('LORD IDE Terminal')).toBeVisible();
  });

  test('terminal accepts input', async ({ page }) => {
    await page.getByLabel('Toggle terminal').click();
    const termInput = page.getByLabel('Terminal input');
    await termInput.fill('echo hello');
    await termInput.press('Enter');
    // Input should be cleared after submit
    await expect(termInput).toHaveValue('');
  });

  test('status bar is visible', async ({ page }) => {
    await expect(page.getByRole('status', { name: /status bar/i })).toBeVisible();
    await expect(page.getByText('LORD Agent Ready')).toBeVisible();
  });

  test('can switch sidebar panels', async ({ page }) => {
    await page.getByLabel('Search').click();
    await expect(page.getByText('Search')).toBeVisible();
    await expect(page.getByLabel('Search files')).toBeVisible();
  });
});
