// LORD IDE — Status Bar (bottom strip)

'use client';

import React from 'react';
import { GitBranch, Bot, TerminalSquare, Wifi, CheckCircle2 } from 'lucide-react';

interface StatusBarProps {
  onToggleTerminal: () => void;
}

export function StatusBar({ onToggleTerminal }: StatusBarProps) {
  return (
    <div
      className="flex items-center justify-between h-6 bg-[#1a1a1a] border-t border-[#2d2d2d] px-3 text-[11px] text-[#858585] shrink-0 select-none"
      role="status"
      aria-label="Status bar"
    >
      {/* Left side */}
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1 text-[#c8a97e] font-semibold">
          <GitBranch size={11} />
          main
        </span>
        <span className="flex items-center gap-1">
          <CheckCircle2 size={11} className="text-[#4ec994]" />
          No problems
        </span>
      </div>

      {/* Center — agent status */}
      <div className="flex items-center gap-1">
        <Bot size={11} className="text-[#c8a97e]" />
        <span className="text-[#c8a97e]">LORD Agent Ready</span>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1">
          <Wifi size={11} className="text-[#4ec994]" />
          MCP Connected
        </span>
        <button
          onClick={onToggleTerminal}
          className="flex items-center gap-1 hover:text-[#d4d4d4] transition-colors"
          aria-label="Toggle terminal"
          title="Toggle Terminal"
        >
          <TerminalSquare size={11} />
          Terminal
        </button>
        <span>TypeScript</span>
        <span>UTF-8</span>
        <span>LF</span>
      </div>
    </div>
  );
}
