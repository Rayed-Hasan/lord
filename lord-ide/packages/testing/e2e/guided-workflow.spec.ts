import { test, expect } from '@playwright/test';

test.describe('LORD IDE Guided First-Run Workflow', () => {
  test('completes sample service -> edit -> diff -> checks -> deploy plan and recovers session', async ({ page }) => {
    const sampleFile = 'lord-ide/examples/lord-api/src/server.js';
    const proposedContent = '// Guided workflow edit\n' +
      '// Keep the health endpoint response explicit for local smoke checks.\n' +
      "import { createServer } from 'node:http';\n";

    await page.route('**/api/files**', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({ json: { ok: true } });
        return;
      }
      const url = new URL(route.request().url());
      if (url.searchParams.get('file')?.endsWith('/src/server.js')) {
        await route.fulfill({ json: { ok: true, content: "import { createServer } from 'node:http';\n", mtimeMs: 1 } });
        return;
      }
      await route.continue();
    });

    await page.route('**/api/lifecycle', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: { ok: true, runs: [] } });
        return;
      }
      const body = route.request().postDataJSON() as { action?: string };
      if (body.action === 'create') {
        await route.fulfill({ json: { ok: true, run: { id: 'run-guided-e2e' } } });
      } else if (body.action === 'runCheck') {
        await route.fulfill({ json: { ok: true, check: { resultStatus: 'passed', exitCode: 0, outputSummary: 'fixture check passed' } } });
      } else if (body.action === 'recommend') {
        await route.fulfill({ json: { ok: true, analysis: { recommendations: [] } } });
      } else if (body.action === 'captureChange') {
        await route.fulfill({ json: { ok: true, run: { id: 'run-guided-e2e', change: { diffs: [{ path: sampleFile, status: 'M' }] } } } });
      } else {
        await route.fulfill({ json: { ok: true, run: { id: 'run-guided-e2e' } } });
      }
    });

    await page.route('**/api/agent', async (route) => {
      const events = [
        `event: session\ndata: ${JSON.stringify({ sessionId: 'guided-agent-session', agentType: 'code' })}\n\n`,
        `event: proposed_edits\ndata: ${JSON.stringify({ edits: [{ id: 'guided-edit', path: sampleFile, originalContent: '', proposedContent, engine: 'fast', applied: false }] })}\n\n`,
        `event: done\ndata: ${JSON.stringify({ sessionId: 'guided-agent-session', messageId: 'guided-reply', proposedEditCount: 1 })}\n\n`,
      ].join('');
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: events });
    });

    await page.goto('/');
    await expect(page.getByTestId('guided-workflow-banner')).toBeVisible();

    // 1. Open Sample Service
    await page.getByTestId('workflow-start-sample').click();
    await expect(page.getByText(/run-guided-e2e/)).toBeVisible({ timeout: 15_000 });

    // 2. Ask Agent to Edit
    await page.getByTestId('workflow-ask-agent').click();
    await page.getByTestId('agent-send').click();
    await page.getByRole('button', { name: 'Apply to Workspace' }).click();
    await expect(page.getByTestId('workflow-review-diff')).toBeEnabled();

    // 3. Review Diff & Git
    await page.getByTestId('workflow-review-diff').click();
    await page.getByTestId('workflow-confirm-diff-review').click();

    // 4. Run Checks
    await page.getByTestId('workflow-run-checks').click();
    await expect(page.getByText(/Check result: passed/i)).toBeVisible({ timeout: 20_000 });

    // 5. Inspect deployment readiness. Terraform init and plan are recorded
    // against the run before graph recommendations are displayed.
    await page.getByTestId('workflow-deploy-plan').click();
    await expect(page.getByText(/Terraform plan passed:/i)).toBeVisible({ timeout: 15_000 });

    // Reload and verify session restores cleanly
    await page.reload();
    await expect(page.getByTestId('guided-workflow-banner')).toBeVisible();
  });
});
