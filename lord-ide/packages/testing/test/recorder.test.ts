import { describe, it, expect } from 'vitest';
import { FlowRecorder, type RecordedFlow } from '../src/recorder/index.js';
import { BrowserAgent, type BrowserDriver } from '../src/healing/browser-agent.js';

function makeFlow(recorder: FlowRecorder): RecordedFlow {
  recorder.start('checkout', 'https://shop.example.com');
  recorder.navigate('https://shop.example.com/checkout');
  recorder.fill('#email', 'user@example.com');
  recorder.fill('#email', 'final@example.com'); // keystroke collapse
  recorder.fill('input[type="password"]', 'hunter2secret');
  recorder.click('#pay-now');
  recorder.click('#pay-now'); // duplicate click collapse
  recorder.select('#country', 'DE');
  recorder.press('Enter');
  recorder.assertText('#status', 'Order confirmed');
  recorder.screenshot('receipt');
  return recorder.stop();
}

describe('flow recorder (Phase 5.2)', () => {
  it('records interactions and coalesces keystrokes + duplicate clicks', () => {
    const recorder = new FlowRecorder();
    const flow = makeFlow(recorder);

    expect(flow.name).toBe('checkout');
    expect(flow.url).toBe('https://shop.example.com'); // start URL; the goto is a recorded action
    // navigate, fill(email), fill(password), click, select, press, assert, screenshot
    expect(flow.actions).toHaveLength(8);
    expect(flow.actions[1]!.kind).toBe('fill');
    expect(flow.actions[1]!.value).toBe('final@example.com'); // last keystroke wins
    expect(flow.actions.filter((a) => a.kind === 'click')).toHaveLength(1);
  });

  it('does not record while stopped and refuses to stop twice', () => {
    const recorder = new FlowRecorder();
    recorder.start('idle', 'https://x.example.com');
    recorder.stop();
    recorder.click('#invisible');
    expect(recorder.actionCount).toBe(0);
    expect(() => recorder.stop()).toThrow(/not recording/);
  });

  it('exports a runnable Playwright spec with masked passwords', () => {
    const recorder = new FlowRecorder();
    const flow = makeFlow(recorder);
    const spec = recorder.toPlaywrightSpec(flow);

    expect(spec).toContain("import { test, expect } from '@playwright/test';");
    expect(spec).toContain("test('checkout', async ({ page }) => {");
    expect(spec).toContain("await page.goto('https://shop.example.com/checkout');");
    expect(spec).toContain("await page.fill('#email', 'final@example.com');");
    expect(spec).toContain("await page.fill('input[type=\"password\"]', '••••••••');");
    expect(spec).not.toContain('hunter2secret');
    expect(spec).toContain("await page.click('#pay-now');");
    expect(spec).toContain("await page.selectOption('#country', 'DE');");
    expect(spec).toContain("await page.press('body', 'Enter');");
    expect(spec).toContain("await expect(page.locator('#status')).toHaveText('Order confirmed');");
    expect(spec).toContain("await page.screenshot({ path: 'receipt.png' });");
  });

  it('escapes quotes and newlines in generated spec values', () => {
    const recorder = new FlowRecorder();
    recorder.start('tricky', 'https://x.example.com');
    recorder.fill('#bio', "line1\nline2 with 'quotes'");
    const flow = recorder.stop();
    const spec = recorder.toPlaywrightSpec(flow);
    expect(spec).toContain("'line1\\nline2 with \\'quotes\\''");
  });

  it('converts assertions into agent acceptance criteria for replay', () => {
    const recorder = new FlowRecorder();
    const flow = makeFlow(recorder);
    const plan = recorder.toGoalPlan(flow);

    expect(plan.goal).toBe('checkout');
    expect(plan.url).toBe('https://shop.example.com');
    expect(plan.actions[0]).toMatchObject({ kind: 'goto', target: 'https://shop.example.com/checkout' });
    expect(plan.actions).toEqual(flow.actions);
    expect(plan.acceptanceCriteria).toContain('#status shows "Order confirmed"');
  });

  it('serializes flows to JSON and restores them', () => {
    const recorder = new FlowRecorder();
    const flow = makeFlow(recorder);
    const json = recorder.toJSON(flow);
    const restored = recorder.fromJSON(json);

    expect(restored.name).toBe(flow.name);
    expect(restored.actions).toEqual(flow.actions);
    expect(() => recorder.fromJSON('not json at all {')).toThrow(/Invalid flow JSON/);
    expect(() => recorder.fromJSON('{"name":"x","url":"y","actions":"nope"}')).toThrow(
      /Invalid flow JSON/,
    );
  });

  it('replays a recorded flow through the BrowserAgent', async () => {
    const recorder = new FlowRecorder();
    const flow = makeFlow(recorder);
    const plan = recorder.toGoalPlan(flow);

    const driver: BrowserDriver = {
      goto: async () => {},
      click: async () => {},
      fill: async () => {},
      select: async () => {},
      hover: async () => {},
      press: async () => {},
      waitFor: async () => {},
      screenshot: async () => '/tmp/receipt.png',
      textContent: async () => 'Order confirmed',
      isVisible: async () => true,
      queryCandidates: async () => [],
    };
    const agent = new BrowserAgent(driver);
    const { passed, results } = await agent.run(plan);

    expect(passed).toBe(true);
    expect(results.every((r) => r.success)).toBe(true);
  });
});
