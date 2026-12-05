'use client';

import React, { useMemo, useState } from 'react';
import { ListTree } from 'lucide-react';
import { extractOutlineSymbols, filterOutlineSymbols } from '@lord/ui';

const SAMPLE_SOURCE = `export interface ServiceConfig {
  endpoint: string;
}

export class AgentOrchestrator {
}

export async function startWorkspaceSession() {}

export type AgentRole = 'architect' | 'code' | 'devops';`;

export function OutlinePanel() {
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState<'ts' | 'python' | 'rust'>('ts');

  const symbols = useMemo(() => {
    const extracted = extractOutlineSymbols(SAMPLE_SOURCE, language);
    return filterOutlineSymbols(extracted, query);
  }, [query, language]);

  return (
    <div className="p-3 flex flex-col gap-3 text-ui-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-foreground font-medium">
          <ListTree size={14} className="text-brand" />
          <span>Symbol Outline</span>
        </div>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as 'ts' | 'python' | 'rust')}
          className="bg-input border border-input-border rounded px-1.5 py-0.5 text-ui-xs text-foreground outline-none"
        >
          <option value="ts">TS</option>
          <option value="python">Py</option>
          <option value="rust">Rust</option>
        </select>
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter symbols..."
        className="w-full bg-input border border-input-border rounded-md px-2 py-1 text-ui-xs text-foreground placeholder-foreground-subtlest outline-none focus:border-input-border-focused"
      />

      <div className="flex flex-col gap-1">
        {symbols.map((sym) => (
          <div
            key={`${sym.line}-${sym.name}`}
            className="flex items-center justify-between px-2 py-1 rounded hover:bg-surface-hover cursor-pointer"
          >
            <div className="flex items-center gap-2 truncate">
              <span className="text-ui-xs uppercase px-1 rounded bg-brand/15 text-brand font-mono">
                {sym.kind.slice(0, 3)}
              </span>
              <span className="text-foreground truncate">{sym.name}</span>
            </div>
            <span className="text-ui-xs text-foreground-subtle font-mono">L{sym.line}</span>
          </div>
        ))}
        {symbols.length === 0 && (
          <p className="text-ui-xs text-foreground-subtle">No matching symbols in current buffer.</p>
        )}
      </div>
    </div>
  );
}
