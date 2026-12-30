import { test, expect } from '@playwright/test';

test.describe('LORD IDE Guided First-Run Workflow', () => {
  test('completes sample service -> edit -> diff -> checks -> deploy plan and recovers session', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('guided-workflow-banner')).toBeVisible();

    // 1. Open Sample Service
    await page.getByTestId('workflow-start-sample').click();
    await expect(page.getByText(/run-/)).toBeVisible({ timeout: 15_000 });

    // 2. Ask Agent to Edit
    await page.getByTestId('workflow-ask-agent').click();

    // 3. Review Diff & Git
    await page.getByTestId('workflow-review-diff').click();

    // 4. Run Checks
    await page.getByTestId('workflow-run-checks').click();
    await expect(page.getByText(/Check result: passed/i)).toBeVisible({ timeout: 20_000 });

    // 5. Inspect Deploy Plan
    await page.getByTestId('workflow-deploy-plan').click();
    await expect(page.getByText(/Deploy readiness:/i)).toBeVisible({ timeout: 15_000 });

    // Reload and verify session restores cleanly
    await page.reload();
    await expect(page.getByTestId('guided-workflow-banner')).toBeVisible();
  });
});
