import { describe, expect, it, vi } from 'vitest';
import {
  buildWebDriverCapabilities,
  generateSeleniumTest,
  SeleniumGridClient,
} from '../src/selenium/index.js';

describe('Selenium integration', () => {
  it('builds W3C WebDriver capabilities with headless args', () => {
    const chrome = buildWebDriverCapabilities({ browser: 'chrome', headless: true }) as {
      capabilities: { alwaysMatch: Record<string, unknown> };
    };
    expect(chrome.capabilities.alwaysMatch['browserName']).toBe('chrome');
    expect(chrome.capabilities.alwaysMatch['goog:chromeOptions']).toEqual({
      args: ['--headless=new', '--no-sandbox', '--disable-gpu'],
    });

    const firefox = buildWebDriverCapabilities({ browser: 'firefox', headless: true }) as {
      capabilities: { alwaysMatch: Record<string, unknown> };
    };
    expect(firefox.capabilities.alwaysMatch['browserName']).toBe('firefox');
    expect(firefox.capabilities.alwaysMatch['moz:firefoxOptions']).toEqual({
      args: ['-headless'],
    });
  });

  it('communicates with Selenium Grid W3C endpoints', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/status')) {
        return new Response(
          JSON.stringify({ value: { ready: true, message: 'Selenium Grid ready', nodes: [{ id: 'node-1', maxSessions: 4 }] } }),
          { status: 200 },
        );
      }
      if (url.endsWith('/session') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ value: { sessionId: 'sess-123', capabilities: { browserName: 'chrome' } } }),
          { status: 200 },
        );
      }
      if (url.endsWith('/session/sess-123/title')) {
        return new Response(JSON.stringify({ value: 'LORD IDE' }), { status: 200 });
      }
      return new Response(JSON.stringify({ value: null }), { status: 200 });
    });

    const client = new SeleniumGridClient('http://localhost:4444', fetchMock as unknown as typeof fetch);
    const status = await client.getStatus();
    expect(status.ready).toBe(true);
    expect(status.nodes[0]?.id).toBe('node-1');

    const session = await client.createSession({ browser: 'chrome' });
    expect(session.sessionId).toBe('sess-123');
    expect(await client.getTitle(session.sessionId)).toBe('LORD IDE');
    await client.deleteSession(session.sessionId);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('generates TypeScript and Python Selenium test scripts', () => {
    const tsCode = generateSeleniumTest({ name: 'HomeCheck', url: 'https://example.com', language: 'ts' });
    expect(tsCode).toContain("import { Builder } from 'selenium-webdriver'");
    expect(tsCode).toContain('runHomeCheck');

    const pyCode = generateSeleniumTest({ name: 'HomeCheck', url: 'https://example.com', language: 'python', browser: 'firefox' });
    expect(pyCode).toContain('from selenium import webdriver');
    expect(pyCode).toContain('FirefoxOptions');
  });
});
