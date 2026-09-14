// LORD IDE — Agent-assisted Playwright test generation
// Converts natural language descriptions into Playwright test code

export interface TestGenOptions {
  description: string;
  baseUrl?: string;
  testFile?: string;
  language?: 'typescript' | 'javascript';
  usePageObject?: boolean;
}

export interface GeneratedTest {
  code: string;
  filename: string;
  description: string;
}

/**
 * Generate a Playwright test scaffold from a natural language description.
 * In the full IDE, this calls the Test Agent via the agent runtime.
 * Here we provide the prompt template that gets sent to the agent.
 */
export function buildTestGenPrompt(options: TestGenOptions): string {
  const {
    description,
    baseUrl = 'http://localhost:3000',
    language = 'typescript',
    usePageObject = true,
  } = options;

  return `Generate a complete Playwright test in ${language} for the following scenario:

"${description}"

Requirements:
- Base URL: ${baseUrl}
- Use @playwright/test (import { test, expect } from '@playwright/test')
- ${usePageObject ? 'Use a page object pattern with a class extending LordPageObject' : 'Use inline selectors'}
- Include: page navigation, interactions, and assertions
- Handle loading states and async operations
- Use getByRole, getByLabel, getByText selectors (prefer accessible selectors)
- Add aria-label or data-testid attributes in comments where they should be added to the app
- Include at least one error/failure scenario
- Structure with describe and test blocks
- Add JSDoc comment describing what the test validates

Output ONLY the complete TypeScript file. No explanation before or after.`;
}

/**
 * Parse agent output into a structured GeneratedTest object.
 * Extracts the code block from markdown if present.
 */
export function parseGeneratedTest(
  agentOutput: string,
  options: TestGenOptions,
): GeneratedTest {
  // Extract code from markdown code blocks if present
  const codeBlockMatch = agentOutput.match(/```(?:typescript|ts|javascript|js)?\n([\s\S]+?)```/);
  const code = codeBlockMatch ? codeBlockMatch[1]!.trim() : agentOutput.trim();

  // Derive filename from description
  const filename = options.testFile ??
    options.description
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 50) + '.spec.ts';

  return {
    code,
    filename,
    description: options.description,
  };
}

/** Example: pre-built test templates for common patterns */
export const TEST_TEMPLATES = {
  login: (baseUrl = 'http://localhost:3000') => `
import { test, expect } from '@playwright/test';

test.describe('Authentication', () => {
  test('user can log in with valid credentials', async ({ page }) => {
    await page.goto('${baseUrl}/login');

    await page.getByLabel('Email').fill('user@example.com');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL('${baseUrl}/dashboard');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });

  test('shows error for invalid credentials', async ({ page }) => {
    await page.goto('${baseUrl}/login');

    await page.getByLabel('Email').fill('wrong@example.com');
    await page.getByLabel('Password').fill('wrongpassword');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('alert')).toContainText('Invalid credentials');
  });
});
`.trim(),

  apiList: (baseUrl = 'http://localhost:3000', resource = 'users') => `
import { test, expect } from '@playwright/test';

test.describe('${resource} list page', () => {
  test('displays list of ${resource}', async ({ page }) => {
    await page.goto('${baseUrl}/${resource}');

    await expect(page.getByRole('list')).toBeVisible();
    const items = page.getByRole('listitem');
    await expect(items).not.toHaveCount(0);
  });

  test('can search ${resource}', async ({ page }) => {
    await page.goto('${baseUrl}/${resource}');

    const searchInput = page.getByRole('searchbox');
    await searchInput.fill('test');
    await page.keyboard.press('Enter');

    await page.waitForLoadState('networkidle');
    // Assert results updated
  });
});
`.trim(),
};
