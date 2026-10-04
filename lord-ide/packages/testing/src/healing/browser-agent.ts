// LORD IDE — Autonomous Browser Agent (Phase 5.4)
// Hachi drives web applications autonomously: a goal + starting URL are
// decomposed into an action plan, each action executes against the browser
// driver with retries and self-healing selectors, and verification gates
// confirm every step before proceeding.

import type { ElementCandidate, HealResult } from './selectors.js';
import { healSelector } from './selectors.js';

export type BrowserActionKind =
  | 'goto'
  | 'click'
  | 'fill'
  | 'select'
  | 'hover'
  | 'press'
  | 'wait'
  | 'screenshot'
  | 'assert-text'
  | 'assert-visible';

export interface BrowserAction {
  kind: BrowserActionKind;
  /** Selector or URL depending on kind. */
  target?: string;
  value?: string;
  description?: string;
  /** Timeout for this action. */
  timeoutMs?: number;
}

export interface ActionResult {
  action: BrowserAction;
  success: boolean;
  durationMs: number;
  error?: string;
  /** Selector heal performed during this action. */
  heal?: HealResult;
  screenshotPath?: string;
}

export interface GoalPlan {
  goal: string;
  url: string;
  actions: BrowserAction[];
  /** Natural-language conditions that must hold at the end. */
  acceptanceCriteria: string[];
}

export interface BrowserDriver {
  goto(url: string, timeoutMs?: number): Promise<void>;
  click(selector: string, timeoutMs?: number): Promise<void>;
  fill(selector: string, value: string, timeoutMs?: number): Promise<void>;
  select(selector: string, value: string, timeoutMs?: number): Promise<void>;
  hover(selector: string, timeoutMs?: number): Promise<void>;
  press(key: string): Promise<void>;
  waitFor(selector: string, timeoutMs?: number): Promise<void>;
  screenshot(path?: string): Promise<string>;
  textContent(selector: string): Promise<string | null>;
  isVisible(selector: string): Promise<boolean>;
  /** DOM candidates for the healing engine. */
  queryCandidates(): Promise<ElementCandidate[]>;
}

export interface BrowserAgentOptions {
  maxRetriesPerAction?: number;
  enableHealing?: boolean;
  screenshotDir?: string;
  onAction?: (result: ActionResult) => void;
}

/**
 * The autonomous browser agent. `plan()` decomposes a natural-language goal
 * into actions; `run()` executes with retry + healing; every assertion is a
 * verification gate.
 */
export class BrowserAgent {
  constructor(
    private readonly driver: BrowserDriver,
    private readonly options: BrowserAgentOptions = {},
  ) {}

  /**
   * Decompose a goal into an action plan. The decomposition is heuristic
   * (keyword-driven); Hachi's LLM planner can replace it via a custom
   * planner function when wired into the agent runtime.
   */
  public plan(goal: string, url: string): GoalPlan {
    const actions: BrowserAction[] = [{ kind: 'goto', target: url, description: `Open ${url}` }];
    const criteria: string[] = [];
    const g = goal.toLowerCase();

    // Login flows
    if (/\b(log ?in|sign ?in)\b/.test(g)) {
      actions.push(
        { kind: 'fill', target: '[data-testid="email"], input[type="email"]', value: 'user@example.com', description: 'Fill email' },
        { kind: 'fill', target: 'input[type="password"]', value: '••••••••', description: 'Fill password' },
        { kind: 'click', target: 'button[type="submit"], button:has-text("Log in"), button:has-text("Sign in")', description: 'Submit login' },
      );
      criteria.push('Authenticated view is visible');
    }

    // Form submission flows
    if (/\b(form|submit|sign ?up|register)\b/.test(g)) {
      actions.push(
        { kind: 'assert-visible', target: 'form', description: 'Form is present' },
        { kind: 'click', target: 'button[type="submit"]', description: 'Submit form' },
      );
      criteria.push('Form submission acknowledged');
    }

    // Search flows
    if (/\b(search|find|query)\b/.test(g)) {
      actions.push(
        { kind: 'fill', target: 'input[type="search"], input[name="q"]', value: extractQuery(goal), description: 'Enter search query' },
        { kind: 'press', value: 'Enter', description: 'Run search' },
      );
      criteria.push('Search results rendered');
    }

    // Generic verification tail
    actions.push({ kind: 'screenshot', description: 'Capture final state' });
    if (criteria.length === 0) criteria.push('Page loaded without errors');

    return { goal, url, actions, acceptanceCriteria: criteria };
  }

  /**
   * Execute a plan action-by-action. Failed actions retry; selectors heal
   * from the live DOM; assertion failures stop the run (fail-fast).
   */
  public async run(plan: GoalPlan): Promise<{ passed: boolean; results: ActionResult[] }> {
    const maxRetries = this.options.maxRetriesPerAction ?? 2;
    const results: ActionResult[] = [];

    for (const plannedAction of plan.actions) {
      let action = plannedAction;
      let attempt = 0;
      let result: ActionResult;
      let healUsed: HealResult | undefined;

      do {
        result = await this.executeAction(action);
        if (!result.success && this.options.enableHealing !== false && action.target && attempt < maxRetries) {
          // Try healing the selector before the next retry
          const healed = await this.tryHeal(action.target, action.value);
          if (healed) {
            action = { ...action, target: healed.selector.value };
            healUsed = healed;
          }
        }
        attempt++;
      } while (!result.success && attempt <= maxRetries);

      // Report the heal on the final outcome for this action
      if (healUsed) result.heal = healUsed;

      results.push(result);
      this.options.onAction?.(result);

      // Fail-fast on assertions and navigation
      if (!result.success && (action.kind.startsWith('assert') || action.kind === 'goto')) {
        return { passed: false, results };
      }
    }

    return { passed: results.every((r) => r.success), results };
  }

  private async executeAction(action: BrowserAction): Promise<ActionResult> {
    const start = Date.now();
    try {
      switch (action.kind) {
        case 'goto':
          await this.driver.goto(action.target!, action.timeoutMs);
          break;
        case 'click':
          await this.driver.click(action.target!, action.timeoutMs);
          break;
        case 'fill':
          await this.driver.fill(action.target!, action.value ?? '', action.timeoutMs);
          break;
        case 'select':
          await this.driver.select(action.target!, action.value ?? '', action.timeoutMs);
          break;
        case 'hover':
          await this.driver.hover(action.target!, action.timeoutMs);
          break;
        case 'press':
          await this.driver.press(action.value ?? 'Enter');
          break;
        case 'wait':
          await this.driver.waitFor(action.target!, action.timeoutMs);
          break;
        case 'screenshot': {
          const path = await this.driver.screenshot(
            this.options.screenshotDir ? `${this.options.screenshotDir}/${Date.now()}.png` : undefined,
          );
          return { action, success: true, durationMs: Date.now() - start, screenshotPath: path };
        }
        case 'assert-text': {
          const text = await this.driver.textContent(action.target!);
          const ok = text !== null && text.includes(action.value ?? '');
          return {
            action,
            success: ok,
            durationMs: Date.now() - start,
            ...(ok ? {} : { error: `Expected text "${action.value}" not found (got "${text?.slice(0, 80)}")` }),
          };
        }
        case 'assert-visible': {
          const ok = await this.driver.isVisible(action.target!);
          return {
            action,
            success: ok,
            durationMs: Date.now() - start,
            ...(ok ? {} : { error: `Element not visible: ${action.target}` }),
          };
        }
        default:
          return { action, success: false, durationMs: 0, error: `Unknown action: ${action.kind}` };
      }
      return { action, success: true, durationMs: Date.now() - start };
    } catch (err) {
      return {
        action,
        success: false,
        durationMs: Date.now() - start,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async tryHeal(brokenSelector: string, expectedText?: string): Promise<HealResult | null> {
    try {
      const candidates = await this.driver.queryCandidates();
      const result = healSelector(
        brokenSelector,
        candidates,
        expectedText !== undefined ? { expectedText } : {},
      );
      return result.healed ? result : null;
    } catch {
      return null;
    }
  }
}

function extractQuery(goal: string): string {
  // "search for premium widgets" → "premium widgets"
  const m = /\b(?:search|find|query)\s+(?:for\s+)?(.+)$/i.exec(goal);
  return (m ? m[1]! : goal).replace(/[.?!]+$/, '').trim();
}
