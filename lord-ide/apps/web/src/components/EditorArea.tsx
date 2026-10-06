// LORD IDE — Monaco-based editor area

'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';

// Dynamically imported to avoid SSR issues with Monaco
const MonacoEditorLazy = React.lazy(() =>
  import('@monaco-editor/react').then((m) => ({ default: m.default })),
);

interface Tab {
  id: string;
  label: string;
  language: string;
  content: string;
  dirty: boolean;
}

const INITIAL_TABS: Tab[] = [
  {
    id: 'welcome',
    label: 'Welcome',
    language: 'markdown',
    content: `# Welcome to LORD IDE

> **L**ayer of **O**rchestrated **R**ational **D**evelopment

The agent-first coding IDE. Press \`Cmd/Ctrl+Shift+A\` to open the Agent Sidebar.

## Quick Start

1. Open the **Agent Sidebar** → chat with the Code Agent
2. Use the **Terminal** (\`Ctrl+\`\` \`) → run \`claw\` for CLI agent tasks
3. Open the **MCP Hub** → connect your tools
4. Browse **Public APIs** → find integrations instantly

Happy coding.
`,
    dirty: false,
  },
];

export function EditorArea() {
  const [tabs, setTabs] = useState<Tab[]>(INITIAL_TABS);
  const [activeTab, setActiveTab] = useState<string>('welcome');

  const currentTab = tabs.find((t) => t.id === activeTab);

  const closeTab = (id: string) => {
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTab === id) {
      setActiveTab(remaining[remaining.length - 1]?.id ?? '');
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 min-w-0 bg-panel">
      {/* Tab bar */}
      <div className="flex items-center bg-background-alt border-b border-border overflow-x-auto shrink-0">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`
              flex items-center gap-2 px-3 h-9 text-ui-base cursor-pointer shrink-0 border-r border-border
              transition-colors duration-75
              ${activeTab === tab.id
                ? 'bg-panel text-foreground border-t border-t-brand'
                : 'bg-background-alt text-foreground-subtle hover:text-foreground'
              }
            `}
          >
            <span>{tab.label}</span>
            {tab.dirty && <span className="w-1.5 h-1.5 rounded-full bg-brand" />}
            <button
              onClick={(e) => { e.stopPropagation(); closeTab(tab.id); }}
              className="text-foreground-subtle hover:text-foreground rounded-md transition-colors"
              aria-label={`Close ${tab.label}`}
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>

      {/* Editor */}
      <div className="flex-1 min-h-0">
        {currentTab ? (
          <React.Suspense fallback={
            <div className="flex items-center justify-center h-full text-foreground-subtle text-ui-base">
              Loading editor…
            </div>
          }>
            <MonacoEditorLazy
              height="100%"
              language={currentTab.language}
              value={currentTab.content}
              theme="vs-dark"
              options={{
                fontSize: 14,
                fontFamily: 'JetBrains Mono, Menlo, Monaco, Consolas, monospace',
                fontLigatures: true,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                padding: { top: 12, bottom: 12 },
                renderLineHighlight: 'gutter',
                cursorBlinking: 'smooth',
                smoothScrolling: true,
              }}
            />
          </React.Suspense>
        ) : (
          <div className="flex items-center justify-center h-full text-foreground-subtle text-ui-base">
            No file open
          </div>
        )}
      </div>
    </div>
  );
}
