// LORD IDE — Browser Flow Recorder (Phase 5.2)
// Records user interactions in the live browser (via the IDE's driver bridge)
// as a durable flow, then exports it either as a runnable Playwright spec or
// as a GoalPlan the autonomous BrowserAgent can replay with healing enabled.
// Inspired by Playwright codegen + ZCode browser-use.

import type { BrowserAction, BrowserActionKind, GoalPlan } from '../healing/browser-agent.js';

/** A saved recording: ordered actions captured from live browser interaction. */
export interface RecordedFlow {
  id: string;
  name: string;
  /** URL the recording started from. */
  url: string;
  actions: BrowserAction[];
  createdAt: number;
  durationMs: number;
}

export interface RecorderOptions {
  /**
   * Consecutive interactions on the same target inside this window collapse
   * into one action (keystroke streams become a single `fill`).
   */
  coalesceWindowMs?: number;
  /** Replace password-field values with bullets in exports. Default true. */
  maskPasswords?: boolean;
}

interface TimestampedAction {
  action: BrowserAction;
  at: number;
}

const MASKED = '••••••••';

function looksLikePasswordField(selector: string | undefined): boolean {
  return !!selector && /type=["']?password|name=["']?password/i.test(selector);
}

/** Escape a value for embedding in a single-quoted TypeScript string. */
function escapeTs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n');
}

let flowCounter = 0;

/**
 * The flow recorder. The IDE's browser driver bridge calls the `click`,
 * `fill`, `press`, … emitters as the user interacts; `stop()` finalizes the
 * flow for export or replay.
 */
export class FlowRecorder {
  private flow: TimestampedAction[] = [];
  private recording = false;
  private name = 'recorded-flow';
  private url = 'about:blank';
  private startedAt = 0;

  constructor(private readonly options: RecorderOptions = {}) {}

  public start(name: string, url: string): void {
    this.flow = [];
    this.name = name;
    this.url = url;
    this.startedAt = Date.now();
    this.recording = true;
  }

  public get isRecording(): boolean {
    return this.recording;
  }

  public get actionCount(): number {
    return this.flow.length;
  }

  /** Raw capture point for driver bridges that translate DOM events. */
  public record(kind: BrowserActionKind, target?: string, value?: string, timeoutMs?: number): void {
    if (!this.recording) return;
    this.push({ kind, ...(target !== undefined ? { target } : {}), ...(value !== undefined ? { value } : {}), ...(timeoutMs !== undefined ? { timeoutMs } : {}) });
  }

  public navigate(url: string): void {
    this.record('goto', url);
  }

  public click(selector: string): void {
    this.record('click', selector);
  }

  public fill(selector: string, value: string): void {
    this.record('fill', selector, value);
  }

  public select(selector: string, value: string): void {
    this.record('select', selector, value);
  }

  public hover(selector: string): void {
    this.record('hover', selector);
  }

  public press(key: string): void {
    this.record('press', 'body', key);
  }

  public waitFor(selector: string, timeoutMs?: number): void {
    this.record('wait', selector, undefined, timeoutMs);
  }

  public screenshot(label?: string): void {
    this.record('screenshot', label ?? 'recording');
  }

  public assertText(selector: string, expected: string): void {
    this.record('assert-text', selector, expected);
  }

  public assertVisible(selector: string): void {
    this.record('assert-visible', selector);
  }

  private push(action: BrowserAction): void {
    const now = Date.now();
    const window = this.options.coalesceWindowMs ?? 300;
    const previous = this.flow[this.flow.length - 1];

    if (previous) {
      const sameTarget = previous.action.target === action.target;
      const withinWindow = now - previous.at <= window;
      // Keystroke/fill streams on the same field keep only the latest value.
      if (withinWindow && sameTarget && action.kind === 'fill' && previous.action.kind === 'fill') {
        previous.action = {
          ...previous.action,
          ...(action.value !== undefined ? { value: action.value } : {}),
        };
        previous.at = now;
        return;
      }
      // Duplicate clicks/hovers on the same element inside the window are one.
      if (
        withinWindow &&
        sameTarget &&
        action.kind === previous.action.kind &&
        (action.kind === 'click' || action.kind === 'hover')
      ) {
        previous.at = now;
        return;
      }
    }

    this.flow.push({ action, at: now });
  }

  /** Finalize and return the recording. */
  public stop(): RecordedFlow {
    if (!this.recording) throw new Error('Recorder is not recording');
    this.recording = false;
    const actions = this.flow.map((f) => f.action);
    return {
      id: `flow-${++flowCounter}-${Date.now().toString(36)}`,
      name: this.name,
      url: this.url,
      actions,
      createdAt: this.startedAt,
      durationMs: Date.now() - this.startedAt,
    };
  }

  /** Serialize a flow for persistence (project `.lord/flows/*.json`). */
  public toJSON(flow: RecordedFlow): string {
    return JSON.stringify(flow, null, 2);
  }

  /** Restore a flow from `toJSON` output. Throws on malformed input. */
  public fromJSON(json: string): RecordedFlow {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error('Invalid flow JSON');
    }
    const flow = parsed as Partial<RecordedFlow> | null;
    if (!flow || !Array.isArray(flow.actions) || typeof flow.name !== 'string' || typeof flow.url !== 'string') {
      throw new Error('Invalid flow JSON');
    }
    for (const action of flow.actions) {
      if (!action || typeof action.kind !== 'string') throw new Error('Invalid flow JSON');
    }
    return {
      id: flow.id ?? `flow-restored-${Date.now().toString(36)}`,
      name: flow.name,
      url: flow.url,
      actions: flow.actions,
      createdAt: flow.createdAt ?? Date.now(),
      durationMs: flow.durationMs ?? 0,
    };
  }

  /** Export as a runnable `@playwright/test` spec file. */
  public toPlaywrightSpec(flow: RecordedFlow, options: { testName?: string } = {}): string {
    const mask = this.options.maskPasswords ?? true;
    const testName = options.testName ?? flow.name;
    const lines: string[] = [
      `import { test, expect } from '@playwright/test';`,
      '',
      `test('${escapeTs(testName)}', async ({ page }) => {`,
    ];

    let screenshotIndex = 0;
    for (const action of flow.actions) {
      const target = action.target !== undefined ? escapeTs(action.target) : '';
      const value = action.value !== undefined ? escapeTs(action.value) : '';
      switch (action.kind) {
        case 'goto':
          lines.push(`  await page.goto('${target}');`);
          break;
        case 'click':
          lines.push(`  await page.click('${target}');`);
          break;
        case 'fill': {
          const out = mask && looksLikePasswordField(action.target) ? MASKED : value;
          lines.push(`  await page.fill('${target}', '${out}');`);
          break;
        }
        case 'select':
          lines.push(`  await page.selectOption('${target}', '${value}');`);
          break;
        case 'hover':
          lines.push(`  await page.hover('${target}');`);
          break;
        case 'press':
          lines.push(`  await page.press('body', '${value}');`);
          break;
        case 'wait': {
          const timeout = action.timeoutMs !== undefined ? `, { timeout: ${action.timeoutMs} }` : '';
          lines.push(`  await page.waitForSelector('${target}'${timeout});`);
          break;
        }
        case 'screenshot': {
          screenshotIndex++;
          const base = target !== '' ? target : `screenshot-${screenshotIndex}`;
          const path = /\.\w+$/.test(base) ? base : `${base}.png`;
          lines.push(`  await page.screenshot({ path: '${escapeTs(path)}' });`);
          break;
        }
        case 'assert-text':
          lines.push(`  await expect(page.locator('${target}')).toHaveText('${value}');`);
          break;
        case 'assert-visible':
          lines.push(`  await expect(page.locator('${target}')).toBeVisible();`);
          break;
      }
    }

    lines.push('});');
    return lines.join('\n') + '\n';
  }

  /** Convert to a plan the autonomous BrowserAgent can replay with healing. */
  public toGoalPlan(flow: RecordedFlow): GoalPlan {
    const criteria: string[] = [];
    for (const action of flow.actions) {
      if (action.kind === 'assert-text') {
        criteria.push(`${action.target} shows "${action.value}"`);
      } else if (action.kind === 'assert-visible') {
        criteria.push(`${action.target} is visible`);
      }
    }
    return {
      goal: flow.name,
      url: flow.url,
      actions: flow.actions,
      acceptanceCriteria: criteria.length > 0 ? criteria : ['Recorded flow replays without errors'],
    };
  }
}
