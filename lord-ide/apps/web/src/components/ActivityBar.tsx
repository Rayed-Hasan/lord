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
  Workflow,
  Bug,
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
  | 'lifecycle'
  | 'debug'
  | null;

interface ActivityBarProps {
  activePanel: SidebarPanel;
  onPanelChange: (panel: SidebarPanel) => void;
  onToggleAgent: () => void;
  onOpenSettings: () => void;
  agentOpen: boolean;
  /** Optional count badges per panel (e.g. pending lifecycle approvals). */
  badges?: Partial<Record<Exclude<SidebarPanel, null>, number>>;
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
  { id: 'lifecycle' as const, icon: Workflow, label: 'Lifecycle Runs' },
  { id: 'debug' as const, icon: Bug, label: 'Debug (DAP)' },
];

export function ActivityBar({
  activePanel,
  onPanelChange,
  onToggleAgent,
  onOpenSettings,
  agentOpen,
  badges,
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
              relative flex items-center justify-center w-10 h-10 rounded-md
              transition-colors duration-100
              ${activePanel === id
                ? 'text-brand border-l-2 border-brand'
                : 'text-foreground-subtle hover:text-foreground'
              }
            `}
          >
            <Icon size={20} strokeWidth={1.5} />
            {badges?.[id] ? (
              <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-warning text-[9px] font-bold text-background flex items-center justify-center">
                {badges[id]! > 99 ? '99+' : badges[id]}
              </span>
            ) : null}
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
