// LORD IDE — Selenium WebDriver & Grid Integration (@lord/testing)
// Native W3C WebDriver / Selenium Grid client, local runner, and test generator.

import type { TestRunResult } from '@lord/core';
import { runCommand, type CommandRunnerOptions } from '../index.js';

export type SeleniumBrowser = 'chrome' | 'firefox' | 'edge' | 'safari';

export interface SeleniumSessionOptions {
  /** Selenium Grid or standalone WebDriver URL (default: http://localhost:4444). */
  gridUrl?: string;
  browser?: SeleniumBrowser;
  headless?: boolean;
  capabilities?: Record<string, unknown>;
  timeoutMs?: number;
}

export interface SeleniumGridStatus {
  ready: boolean;
  message: string;
  nodes: Array<{
    id: string;
    uri?: string;
    availability?: string;
    maxSessions?: number;
  }>;
}

export interface SeleniumSession {
  sessionId: string;
  capabilities: Record<string, unknown>;
}

export interface SeleniumSuiteOptions extends CommandRunnerOptions {
  /** Runner flavor: 'side' (selenium-side-runner), 'node' (npx mocha/vitest), 'python' (pytest), 'java' (mvn test). */
  runner?: 'side' | 'node' | 'python' | 'java';
  /** Target test file, .side project, or pattern. */
  target?: string;
  /** Selenium Grid server URL passed via --server or SELENIUM_REMOTE_URL. */
  gridUrl?: string;
  browser?: SeleniumBrowser;
  headless?: boolean;
}

/** Build W3C WebDriver capabilities for the requested browser and headless flag. */
export function buildWebDriverCapabilities(options: SeleniumSessionOptions = {}): Record<string, unknown> {
  const browser = options.browser ?? 'chrome';
  const headless = options.headless ?? true;
  const browserNameMap: Record<SeleniumBrowser, string> = {
    chrome: 'chrome',
    firefox: 'firefox',
    edge: 'MicrosoftEdge',
    safari: 'safari',
  };

  const caps: Record<string, unknown> = {
    browserName: browserNameMap[browser],
    ...options.capabilities,
  };

  if (headless) {
    if (browser === 'chrome') {
      caps['goog:chromeOptions'] = { args: ['--headless=new', '--no-sandbox', '--disable-gpu'] };
    } else if (browser === 'firefox') {
      caps['moz:firefoxOptions'] = { args: ['-headless'] };
    } else if (browser === 'edge') {
      caps['ms:edgeOptions'] = { args: ['--headless=new', '--no-sandbox'] };
    }
  }

  return { capabilities: { alwaysMatch: caps } };
}

/** W3C WebDriver & Selenium Grid 4 HTTP client. */
export class SeleniumGridClient {
  public readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(gridUrl = 'http://localhost:4444', fetchImpl: typeof fetch = fetch) {
    this.baseUrl = gridUrl.replace(/\/+$/, '');
    this.fetchImpl = fetchImpl;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Selenium WebDriver ${init?.method ?? 'GET'} ${path} failed (${res.status}): ${body}`);
    }
    const json = (await res.json()) as { value?: T };
    return (json.value ?? json) as T;
  }

  /** Check Selenium Grid / standalone server readiness and node slots. */
  public async getStatus(): Promise<SeleniumGridStatus> {
    const val = await this.request<{
      ready?: boolean;
      message?: string;
      nodes?: Array<{ id?: string; uri?: string; availability?: string; maxSessions?: number }>;
    }>('/status');
    return {
      ready: Boolean(val.ready),
      message: val.message ?? '',
      nodes: (val.nodes ?? []).map((n) => ({
        id: n.id ?? '',
        ...(n.uri !== undefined ? { uri: n.uri } : {}),
        ...(n.availability !== undefined ? { availability: n.availability } : {}),
        ...(n.maxSessions !== undefined ? { maxSessions: n.maxSessions } : {}),
      })),
    };
  }

  /** Start a new W3C WebDriver session. */
  public async createSession(options: SeleniumSessionOptions = {}): Promise<SeleniumSession> {
    const payload = buildWebDriverCapabilities(options);
    const val = await this.request<{ sessionId?: string; capabilities?: Record<string, unknown> }>('/session', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      sessionId: val.sessionId ?? '',
      capabilities: val.capabilities ?? {},
    };
  }

  public async navigate(sessionId: string, url: string): Promise<void> {
    await this.request(`/session/${encodeURIComponent(sessionId)}/url`, {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  }

  public async findElement(
    sessionId: string,
    using: 'css selector' | 'xpath' | 'link text' | 'tag name',
    value: string,
  ): Promise<string> {
    const val = await this.request<Record<string, string>>(
      `/session/${encodeURIComponent(sessionId)}/element`,
      {
        method: 'POST',
        body: JSON.stringify({ using, value }),
      },
    );
    const key = Object.keys(val)[0];
    if (!key) throw new Error('WebDriver returned empty element reference');
    return val[key]!;
  }

  public async clickElement(sessionId: string, elementId: string): Promise<void> {
    await this.request(
      `/session/${encodeURIComponent(sessionId)}/element/${encodeURIComponent(elementId)}/click`,
      { method: 'POST', body: '{}' },
    );
  }

  public async sendKeys(sessionId: string, elementId: string, text: string): Promise<void> {
    await this.request(
      `/session/${encodeURIComponent(sessionId)}/element/${encodeURIComponent(elementId)}/value`,
      { method: 'POST', body: JSON.stringify({ text, value: text.split('') }) },
    );
  }

  public async getTitle(sessionId: string): Promise<string> {
    return this.request<string>(`/session/${encodeURIComponent(sessionId)}/title`);
  }

  public async screenshot(sessionId: string): Promise<string> {
    return this.request<string>(`/session/${encodeURIComponent(sessionId)}/screenshot`);
  }

  public async deleteSession(sessionId: string): Promise<void> {
    await this.request(`/session/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
  }
}

/** Run a Selenium test suite via selenium-side-runner, Mocha, pytest, or Maven. */
export async function runSeleniumSuite(
  cwd: string,
  options: SeleniumSuiteOptions = {},
): Promise<TestRunResult> {
  const runner = options.runner ?? 'side';
  const env: Record<string, string> = { ...(options.env ?? {}) };
  if (options.gridUrl) env['SELENIUM_REMOTE_URL'] = options.gridUrl;
  if (options.browser) env['SELENIUM_BROWSER'] = options.browser;
  if (options.headless !== undefined) env['SELENIUM_HEADLESS'] = String(options.headless);

  let cmd = 'npx';
  let args: string[] = [];

  if (runner === 'side') {
    args = ['selenium-side-runner'];
    if (options.gridUrl) args.push('--server', options.gridUrl);
    if (options.browser) args.push('-c', `browserName=${options.browser}`);
    if (options.target) args.push(options.target);
  } else if (runner === 'node') {
    args = ['mocha', ...(options.target ? [options.target] : ['tests/selenium/**/*.test.js'])];
  } else if (runner === 'python') {
    cmd = 'pytest';
    args = options.target ? [options.target] : ['tests/selenium'];
  } else {
    cmd = 'mvn';
    args = ['test', ...(options.target ? [`-Dtest=${options.target}`] : [])];
  }

  const res = await runCommand(cmd, args, {
    cwd,
    env,
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.onOutput !== undefined ? { onOutput: options.onOutput } : {}),
  });

  const combined = `${res.stdout}\n${res.stderr}`;
  const passedMatch = /(\d+)\s+(?:passed|passing)/i.exec(combined);
  const failedMatch = /(\d+)\s+(?:failed|failing)/i.exec(combined);
  const skippedMatch = /(\d+)\s+(?:skipped|pending)/i.exec(combined);

  const passed = passedMatch ? Number(passedMatch[1]) : res.exitCode === 0 ? 1 : 0;
  const failed = failedMatch ? Number(failedMatch[1]) : res.exitCode === 0 ? 0 : 1;
  const skipped = skippedMatch ? Number(skippedMatch[1]) : 0;

  return {
    framework: 'selenium',
    passed,
    failed,
    skipped,
    duration: res.durationMs,
    failures:
      res.exitCode === 0
        ? []
        : [
            {
              testName: `Selenium (${runner}) run failed`,
              message: (res.stderr || res.stdout || `Exited with code ${res.exitCode}`).slice(0, 2000),
            },
          ],
  };
}

/** Generate a starter Selenium WebDriver test script for TypeScript or Python. */
export function generateSeleniumTest(spec: {
  name: string;
  url: string;
  language?: 'ts' | 'python';
  browser?: SeleniumBrowser;
}): string {
  const browser = spec.browser ?? 'chrome';
  if (spec.language === 'python') {
    return [
      'import os',
      'from selenium import webdriver',
      '',
      `def test_${spec.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}():`,
      `    options = webdriver.${browser === 'firefox' ? 'FirefoxOptions' : 'ChromeOptions'}()`,
      browser !== 'firefox'
        ? "    options.add_argument('--headless=new')"
        : "    options.add_argument('-headless')",
      "    remote = os.environ.get('SELENIUM_REMOTE_URL')",
      '    driver = webdriver.Remote(command_executor=remote, options=options) if remote else webdriver.' +
        (browser === 'firefox' ? 'Firefox' : 'Chrome') +
        '(options=options)',
      '    try:',
      `        driver.get(${JSON.stringify(spec.url)})`,
      '        assert driver.title',
      '    finally:',
      '        driver.quit()',
      '',
    ].join('\n');
  }

  return [
    "import { Builder } from 'selenium-webdriver';",
    '',
    `export async function run${spec.name.replace(/[^A-Za-z0-9]+/g, '')}(): Promise<void> {`,
    `  const builder = new Builder().forBrowser(${JSON.stringify(browser)});`,
    "  if (process.env.SELENIUM_REMOTE_URL) builder.usingServer(process.env.SELENIUM_REMOTE_URL);",
    '  const driver = await builder.build();',
    '  try {',
    `    await driver.get(${JSON.stringify(spec.url)});`,
    '    const title = await driver.getTitle();',
    "    if (!title) throw new Error('Expected non-empty page title');",
    '  } finally {',
    '    await driver.quit();',
    '  }',
    '}',
    '',
  ].join('\n');
}
