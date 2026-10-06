// LORD IDE — Activity Bar (leftmost icon strip)

'use client';

import React from 'react';
import {
  Files,
  Search,
  GitBranch,
  Puzzle,
  Bot,
  Settings,
  FlaskConical,
  Globe,
} from 'lucide-react';

type SidebarPanel = 'explorer' | 'search' | 'git' | 'extensions' | null;

interface ActivityBarProps {
  activePanel: SidebarPanel;
  onPanelChange: (panel: SidebarPanel) => void;
  onToggleAgent: () => void;
  agentOpen: boolean;
}

const TOP_ITEMS = [
  { id: 'explorer' as const, icon: Files, label: 'Explorer' },
  { id: 'search' as const, icon: Search, label: 'Search' },
  { id: 'git' as const, icon: GitBranch, label: 'Source Control' },
  { id: 'extensions' as const, icon: Puzzle, label: 'Extensions' },
];

export function ActivityBar({
  activePanel,
  onPanelChange,
  onToggleAgent,
  agentOpen,
}: ActivityBarProps) {
  const handleClick = (id: SidebarPanel) => {
    onPanelChange(activePanel === id ? null : id);
  };

  return (
    <div className="flex flex-col items-center w-12 bg-sidebar border-r border-border py-2 shrink-0">
      {/* Top icons */}
      <div className="flex flex-col gap-1 flex-1">
        {TOP_ITEMS.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            title={label}
            aria-label={label}
            onClick={() => handleClick(id)}
            className={`
              flex items-center justify-center w-10 h-10 rounded-md
              transition-colors duration-100
              ${activePanel === id
                ? 'text-brand border-l-2 border-brand'
                : 'text-foreground-subtle hover:text-foreground'
              }
            `}
          >
            <Icon size={20} strokeWidth={1.5} />
          </button>
        ))}

        {/* Testing shortcut */}
        <button
          title="Test Runner"
          aria-label="Test Runner"
          className="flex items-center justify-center w-10 h-10 rounded-md text-foreground-subtle hover:text-foreground transition-colors mt-2"
        >
          <FlaskConical size={20} strokeWidth={1.5} />
        </button>

        {/* Public APIs shortcut */}
        <button
          title="Public API Registry"
          aria-label="Public API Registry"
          className="flex items-center justify-center w-10 h-10 rounded-md text-foreground-subtle hover:text-foreground transition-colors"
        >
          <Globe size={20} strokeWidth={1.5} />
        </button>
      </div>

      {/* Bottom icons */}
      <div className="flex flex-col gap-1 pb-2">
        {/* Agent toggle */}
        <button
          title="Agent Sidebar"
          aria-label="Toggle Agent Sidebar"
          onClick={onToggleAgent}
          className={`
            flex items-center justify-center w-10 h-10 rounded-md
            transition-colors duration-100
            ${agentOpen ? 'text-brand' : 'text-foreground-subtle hover:text-foreground'}
          `}
        >
          <Bot size={20} strokeWidth={1.5} />
        </button>

        {/* Settings */}
        <button
          title="Settings"
          aria-label="Settings"
          className="flex items-center justify-center w-10 h-10 rounded-md text-foreground-subtle hover:text-foreground transition-colors"
        >
          <Settings size={20} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
