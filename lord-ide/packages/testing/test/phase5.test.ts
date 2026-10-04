import { describe, it, expect } from 'vitest';
import {
  parseSelector,
  selectorToString,
  healSelector,
  toSelectorSpec,
  healSpecSource,
  type ElementCandidate,
} from '../src/healing/selectors.js';
import { BrowserAgent, type BrowserDriver } from '../src/healing/browser-agent.js';
import {
  parseV8Coverage,
  parseIstanbulCoverage,
  summarizeCoverage,
  fileCoverageOverlay,
  classifyFlaky,
  buildTestGenPrompt,
  validateGeneratedTests,
  type TestEntry,
} from '../src/coverage/index.js';

describe('self-healing selectors (Phase 5.3)', () => {
  const dom: ElementCandidate[] = [
    { tag: 'button', id: 'submit-btn', classes: ['btn', 'btn-primary'], text: 'Submit order', role: 'button', name: 'Submit order' },
    { tag: 'input', testId: 'email-input', classes: ['form-control'], attributes: { type: 'email', placeholder: 'you@example.com' } },
    { tag: 'a', classes: ['nav-link'], text: 'Pricing', role: 'link', name: 'Pricing' },
    { tag: 'h1', text: 'Welcome to the Dashboard' },
  ];

  it('parses selector strategies', () => {
    expect(parseSelector('[data-testid="save"]')).toEqual({ strategy: 'test-id', value: 'save' });
    expect(parseSelector('#main')).toEqual({ strategy: 'id', value: 'main' });
    expect(parseSelector('text=Log in')).toEqual({ strategy: 'text', value: 'Log in' });
    expect(parseSelector('.btn.btn-primary')).toEqual({ strategy: 'css', value: '.btn.btn-primary' });
    expect(parseSelector('//div[@id="x"]')).toMatchObject({ strategy: 'xpath' });
    expect(selectorToString({ strategy: 'test-id', value: 'save' })).toBe('[data-testid="save"]');
  });

  it('heals a broken id selector to the renamed element', () => {
    const result = healSelector('#submit', dom, { expectedText: 'Submit order' });
    expect(result.healed).toBe(true);
    expect(result.selector.value).toBe('submit-btn');
    expect(result.score).toBeGreaterThan(0.6);
  });

  it('heals via role+name when attributes moved', () => {
    const result = healSelector('role=button[name="Submit"]', dom);
    expect(result.healed).toBe(true);
    expect(result.selector.strategy).toBe('role-name');
    expect(result.selector.value).toContain('Submit order');
  });

  it('does not heal when nothing matches confidently', () => {
    const result = healSelector('#totally-unrelated-thing', dom);
    expect(result.healed).toBe(false);
    expect(result.score).toBeLessThan(0.6);
  });

  it('produces the most stable spec for a candidate', () => {
    expect(toSelectorSpec(dom[1]!)).toEqual({ strategy: 'test-id', value: 'email-input' });
    expect(toSelectorSpec({ tag: 'div', classes: ['card'] })).toEqual({ strategy: 'css', value: 'div.card' });
  });

  it('rewrites spec sources with healed selectors', () => {
    const src = `await page.click('#submit');`;
    const out = healSpecSource(src, [{ broken: '#submit', healed: '#submit-btn' }]);
    expect(out).toBe(`await page.click('#submit-btn');`);
  });
});

describe('autonomous browser agent (Phase 5.4)', () => {
  function fakeDriver(overrides: Partial<BrowserDriver> = {}): BrowserDriver & { clicked: string[] } {
    const clicked: string[] = [];
    return {
      clicked,
      goto: async () => {},
      click: async (sel: string) => {
        clicked.push(sel);
        if (sel === '#stale-submit') throw new Error('Strict mode violation: element not found');
      },
      fill: async () => {},
      select: async () => {},
      hover: async () => {},
      press: async () => {},
      waitFor: async () => {},
      screenshot: async () => '/tmp/shot.png',
      textContent: async () => 'Dashboard',
      isVisible: async () => true,
      queryCandidates: async () => [
        { tag: 'button', id: 'submit-btn', text: 'Submit order', role: 'button' },
      ],
      ...overrides,
    };
  }

  it('decomposes a login goal into a plan', () => {
    const agent = new BrowserAgent(fakeDriver());
    const plan = agent.plan('log in to the admin portal', 'https://app.example.com/login');
    expect(plan.actions[0]!.kind).toBe('goto');
    expect(plan.actions.some((a) => a.kind === 'fill')).toBe(true);
    expect(plan.actions.some((a) => a.kind === 'click')).toBe(true);
    expect(plan.acceptanceCriteria.length).toBeGreaterThan(0);
    expect(plan.actions[plan.actions.length - 1]!.kind).toBe('screenshot');
  });

  it('decomposes a search goal', () => {
    const agent = new BrowserAgent(fakeDriver());
    const plan = agent.plan('search for premium widgets', 'https://shop.example.com');
    const fill = plan.actions.find((a) => a.kind === 'fill');
    expect(fill?.value).toBe('premium widgets');
    expect(plan.actions.some((a) => a.kind === 'press')).toBe(true);
  });

  it('runs all actions successfully', async () => {
    const driver = fakeDriver();
    const agent = new BrowserAgent(driver);
    const plan = agent.plan('visit and verify', 'https://app.example.com');
    const { passed, results } = await agent.run(plan);
    expect(passed).toBe(true);
    expect(results.every((r) => r.success)).toBe(true);
    expect(results.some((r) => r.screenshotPath)).toBe(true);
  });

  it('heals a stale selector mid-run', async () => {
    const driver = fakeDriver();
    const agent = new BrowserAgent(driver, { enableHealing: true });
    const plan = {
      goal: 'submit order',
      url: 'https://shop.example.com',
      actions: [
        { kind: 'goto' as const, target: 'https://shop.example.com' },
        { kind: 'click' as const, target: '#stale-submit', description: 'Submit' },
      ],
      acceptanceCriteria: ['order submitted'],
    };
    const { passed, results } = await agent.run(plan);
    expect(passed).toBe(true);
    const failed = results[1]!;
    expect(failed.heal).toBeDefined();
    expect(failed.heal!.selector.value).toBe('submit-btn');
    expect(driver.clicked.some((c) => c === 'submit-btn')).toBe(true);
  });

  it('fail-fasts on a failed goto', async () => {
    const driver = fakeDriver({
      goto: async (url) => {
        if (url.includes('bad')) throw new Error('net::ERR_NAME_NOT_RESOLVED');
      },
    });
    const agent = new BrowserAgent(driver);
    const plan = {
      goal: 'g',
      url: 'https://bad.example.com',
      actions: [{ kind: 'goto' as const, target: 'https://bad.example.com' }, { kind: 'screenshot' as const }],
      acceptanceCriteria: [],
    };
    const { passed, results } = await agent.run(plan);
    expect(passed).toBe(false);
    expect(results).toHaveLength(1); // screenshot skipped
  });
});

describe('coverage (Phase 5.7)', () => {
  const source = ['function covered() {', '  return 1;', '}', '', 'function uncovered() {', '  return 2;', '}'].join('\n');

  it('parses V8 coverage into uncovered lines', () => {
    const report = {
      result: [
        {
          url: 'file:///project/src/math.ts',
          scriptId: '1',
          functions: [
            { functionName: '', ranges: [{ startOffset: 0, endOffset: source.length, count: 1 }], isBlockCoverage: false },
            { functionName: 'uncovered', ranges: [{ startOffset: source.indexOf('function uncovered'), endOffset: source.length, count: 0 }], isBlockCoverage: false },
          ],
        },
      ],
    };
    const map = parseV8Coverage(report, () => source);
    const uncovered = map.get('/project/src/math.ts')!;
    expect(uncovered.size).toBeGreaterThan(0);
    expect([...uncovered].every((l) => l >= 5)).toBe(true); // lines 5-7 uncovered
  });

  it('parses Istanbul reports', () => {
    const report = {
      '/p/src/a.ts': {
        path: '/p/src/a.ts',
        statementMap: {
          '0': { start: { line: 1 }, end: { line: 1 } },
          '1': { start: { line: 3 }, end: { line: 4 } },
        },
        s: { '0': 5, '1': 0 },
      },
    };
    const map = parseIstanbulCoverage(report);
    const lines = map.get('/p/src/a.ts')!;
    expect(lines.has(1)).toBe(false);
    expect(lines.has(3)).toBe(true);
    expect(lines.has(4)).toBe(true);
  });

  it('summarizes coverage with worst files first', () => {
    const uncovered = new Map<string, Set<number>>([
      ['/p/good.ts', new Set()],
      ['/p/bad.ts', new Set([1, 2, 3, 4, 5])],
    ]);
    const counts = new Map<string, number>([
      ['/p/good.ts', 10],
      ['/p/bad.ts', 10],
    ]);
    const summary = summarizeCoverage(uncovered, counts);
    // good.ts 10/10 + bad.ts 5/10 = 15/20 aggregate
    expect(summary.ratio).toBeCloseTo(0.75, 5);
    expect(summary.files[0]!.path).toBe('/p/bad.ts'); // worst first
  });

  it('builds the inline overlay model', () => {
    const overlay = fileCoverageOverlay('/p/a.ts', 'l1\nl2\nl3', new Set([2]));
    expect(overlay.lines.get(1)).toBe('covered');
    expect(overlay.lines.get(2)).toBe('uncovered');
    expect(overlay.lines.get(3)).toBe('covered');
    expect(overlay.coveredLines).toBe(2);
  });

  it('classifies flaky tests', () => {
    const stable: TestEntry = {
      id: '1', suite: 's', name: 'n', file: 'f.ts', recentRuns: [true, true, true, true], avgDurationMs: 10, lastRunAt: Date.now(),
    };
    const flaky: TestEntry = {
      id: '2', suite: 's', name: 'n', file: 'f.ts', recentRuns: [true, false, true, false], avgDurationMs: 10, lastRunAt: Date.now(),
    };
    expect(classifyFlaky(stable)).toBe('stable');
    expect(classifyFlaky(flaky)).toBe('newly-flaky');
  });
});

describe('AI test generation (Phase 5.6)', () => {
  it('builds a Hachi prompt with spec and source', () => {
    const { system, user } = buildTestGenPrompt({
      source: 'export function add(a, b) { return a + b; }',
      file: 'src/math.ts',
      framework: 'vitest',
      spec: 'test addition including negatives and zero',
    });
    expect(system).toContain('HACHI');
    expect(system).toContain('vitest');
    expect(user).toContain('src/math.ts');
    expect(user).toContain('negatives and zero');
    expect(user).toContain('export function add');
  });

  it('validates generated vitest content', () => {
    const good = `import { describe, it, expect } from 'vitest';\ndescribe('add', () => { it('adds', () => { expect(add(1,2)).toBe(3); }); });`;
    const result = validateGeneratedTests(good, 'vitest');
    expect(result.valid).toBe(true);
  });

  it('rejects .only and real network calls', () => {
    const only = `import { test } from 'vitest';\ntest.only('x', () => {});`;
    expect(validateGeneratedTests(only, 'vitest').issues.join(' ')).toContain('.only');

    const network = `import { describe, it } from 'vitest';\ndescribe('x', () => { it('fetches', async () => { await fetch('https://api.example.com/data'); }); });`;
    expect(validateGeneratedTests(network, 'vitest').issues.join(' ')).toContain('network');
  });

  it('rejects content without any test blocks', () => {
    expect(validateGeneratedTests('just some code, no tests here at all really', 'vitest').valid).toBe(false);
  });
});
