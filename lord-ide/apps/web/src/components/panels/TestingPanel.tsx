'use client';

import React, { useState } from 'react';
import { FlaskConical, Play, Activity, Loader2 } from 'lucide-react';

type TestingFramework = 'selenium' | 'playwright' | 'testcontainers';

export function TestingPanel() {
  const [framework, setFramework] = useState<TestingFramework>('selenium');
  const [target, setTarget] = useState('');
  const [gridUrl, setGridUrl] = useState('http://localhost:4444');
  const [browser, setBrowser] = useState<'chrome' | 'firefox' | 'edge'>('chrome');
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState('Ready to run Selenium, Playwright, or Testcontainers via /api/testing.');

  const run = async (action?: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/testing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          framework,
          ...(action ? { action } : {}),
          options: {
            ...(target.trim() ? { target: target.trim() } : {}),
            ...(framework === 'selenium' ? { gridUrl, browser } : {}),
          },
        }),
      });
      const data = (await res.json()) as unknown;
      setOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setOutput(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-3 flex flex-col gap-3 text-ui-sm">
      <div className="flex items-center gap-2 text-foreground font-medium">
        <FlaskConical size={14} className="text-brand" />
        <span>Testing Fortress</span>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {(['selenium', 'playwright', 'testcontainers'] as const).map((fw) => (
          <button
            key={fw}
            onClick={() => setFramework(fw)}
            className={`px-2 py-1 rounded-md text-ui-xs capitalize border transition-colors ${
              framework === fw
                ? 'bg-brand/15 border-brand text-brand font-medium'
                : 'bg-surface border-border text-foreground-subtle hover:text-foreground'
            }`}
          >
            {fw}
          </button>
        ))}
      </div>

      {framework === 'selenium' && (
        <div className="flex flex-col gap-2">
          <input
            type="text"
            value={gridUrl}
            onChange={(e) => setGridUrl(e.target.value)}
            placeholder="Selenium Grid URL"
            className="bg-input border border-input-border rounded-md px-2 py-1 text-ui-xs text-foreground outline-none focus:border-input-border-focused"
          />
          <select
            value={browser}
            onChange={(e) => setBrowser(e.target.value as 'chrome' | 'firefox' | 'edge')}
            className="bg-input border border-input-border rounded-md px-2 py-1 text-ui-xs text-foreground outline-none"
          >
            <option value="chrome">Chrome (Headless)</option>
            <option value="firefox">Firefox (Headless)</option>
            <option value="edge">Edge (Headless)</option>
          </select>
        </div>
      )}

      <input
        type="text"
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        placeholder="Test file or pattern (optional)"
        className="bg-input border border-input-border rounded-md px-2 py-1.5 text-ui-xs text-foreground outline-none focus:border-input-border-focused"
      />

      <div className="flex gap-1.5">
        <button
          disabled={loading}
          onClick={() => void run()}
          className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-brand text-white text-ui-xs font-medium hover:opacity-90 disabled:opacity-50"
        >
          {loading ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
          <span>Run Suite</span>
        </button>
        {framework === 'selenium' && (
          <button
            disabled={loading}
            onClick={() => void run('gridStatus')}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-surface hover:bg-surface-hover border border-border text-ui-xs text-foreground"
            title="Check Selenium Grid Status"
          >
            <Activity size={12} className="text-brand" />
            <span>Grid</span>
          </button>
        )}
      </div>

      <pre className="bg-background border border-border rounded-md p-2 text-ui-xs text-foreground-subtle overflow-auto max-h-56 whitespace-pre-wrap break-all">
        {output}
      </pre>
    </div>
  );
}
