// LORD IDE — Status Bar (bottom strip)

'use client';

import React from 'react';
import { GitBranch, Bot, TerminalSquare, Wifi, CheckCircle2, AlertCircle } from 'lucide-react';

interface StatusBarProps {
  onToggleTerminal: () => void;
  problemCount?: number;
  language?: string;
  workspaceName?: string;
}

export function StatusBar({
  onToggleTerminal,
  problemCount = 0,
  language = 'TypeScript',
  workspaceName = 'lord',
}: StatusBarProps) {
  return (
    <div
      className="flex items-center justify-between h-6 bg-header border-t border-border px-3 text-ui-xs text-foreground-subtle shrink-0 select-none"
      role="status"
      aria-label="Status bar"
    >
      {/* Left side */}
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1 text-brand font-semibold">
          <GitBranch size={11} />
          {workspaceName} (main)
        </span>
        <span className="flex items-center gap-1">
          {problemCount > 0 ? (
            <>
              <AlertCircle size={11} className="text-warning" />
              <span className="text-warning">{problemCount} problems</span>
            </>
          ) : (
            <>
              <CheckCircle2 size={11} className="text-success" />
              No problems
            </>
          )}
        </span>
      </div>

      {/* Center — agent status */}
      <div className="flex items-center gap-1">
        <Bot size={11} className="text-brand" />
        <span className="text-brand">LORD Agent Ready</span>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1">
          <Wifi size={11} className="text-success" />
          MCP Connected
        </span>
        <button
          onClick={onToggleTerminal}
          className="flex items-center gap-1 hover:text-foreground transition-colors"
          aria-label="Toggle terminal"
          title="Toggle Terminal"
        >
          <TerminalSquare size={11} />
          Terminal
        </button>
        <span>{language}</span>
        <span>UTF-8</span>
        <span>LF</span>
      </div>
    </div>
  );
}
