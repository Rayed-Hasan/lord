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
  Server,
  Flame,
  ListTree,
  BarChart3,
} from 'lucide-react';

export type SidebarPanel =
  | 'explorer'
  | 'search'
  | 'git'
  | 'extensions'
  | 'devops'
  | 'testing'
  | 'heretic'
  | 'outline'
  | 'data-science'
  | null;

interface ActivityBarProps {
  activePanel: SidebarPanel;
  onPanelChange: (panel: SidebarPanel) => void;
  onToggleAgent: () => void;
  onOpenSettings: () => void;
  agentOpen: boolean;
}

const TOP_ITEMS = [
  { id: 'explorer' as const, icon: Files, label: 'Explorer' },
  { id: 'search' as const, icon: Search, label: 'Search' },
  { id: 'git' as const, icon: GitBranch, label: 'Source Control' },
  { id: 'extensions' as const, icon: Puzzle, label: 'Extensions' },
  { id: 'outline' as const, icon: ListTree, label: 'Symbol Outline' },
  { id: 'devops' as const, icon: Server, label: 'DevOps Command Center' },
  { id: 'testing' as const, icon: FlaskConical, label: 'Testing Fortress' },
  { id: 'heretic' as const, icon: Flame, label: 'Heretic Model Lab' },
  { id: 'data-science' as const, icon: BarChart3, label: 'Data Science Suite' },
];

export function ActivityBar({
  activePanel,
  onPanelChange,
  onToggleAgent,
  onOpenSettings,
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

        {/* Public APIs shortcut */}
        <button
          title="Public API Registry"
          aria-label="Public API Registry"
          onClick={() => handleClick('extensions')}
          className="flex items-center justify-center w-10 h-10 rounded-md text-foreground-subtle hover:text-foreground transition-colors mt-2"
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
          title="Settings (Ctrl+,)"
          aria-label="Settings"
          onClick={onOpenSettings}
          className="flex items-center justify-center w-10 h-10 rounded-md text-foreground-subtle hover:text-foreground transition-colors"
        >
          <Settings size={20} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
