// LORD IDE Web — Main IDE shell layout

'use client';

import React, { useState } from 'react';
import { ActivityBar } from './ActivityBar';
import { Sidebar } from './Sidebar';
import { EditorArea } from './EditorArea';
import { AgentSidebar } from './AgentSidebar';
import { StatusBar } from './StatusBar';
import { Terminal } from './Terminal';

export function IDEShell() {
  const [agentSidebarOpen, setAgentSidebarOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [activeSidebarPanel, setActiveSidebarPanel] = useState<
    'explorer' | 'search' | 'git' | 'extensions' | null
  >('explorer');

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#0d0d0d] text-[#d4d4d4]">
      {/* Top bar / title bar */}
      <div className="flex items-center h-8 bg-[#1a1a1a] border-b border-[#2d2d2d] px-4 select-none shrink-0">
        <span className="text-xs font-semibold tracking-widest text-[#c8a97e] uppercase">
          LORD IDE
        </span>
      </div>

      {/* Main IDE layout */}
      <div className="flex flex-1 min-h-0">
        {/* Activity bar */}
        <ActivityBar
          activePanel={activeSidebarPanel}
          onPanelChange={setActiveSidebarPanel}
          onToggleAgent={() => setAgentSidebarOpen((v) => !v)}
          agentOpen={agentSidebarOpen}
        />

        {/* File explorer / search sidebar */}
        {activeSidebarPanel && (
          <Sidebar panel={activeSidebarPanel} />
        )}

        {/* Editor area + terminal */}
        <div className="flex flex-col flex-1 min-w-0">
          <EditorArea />
          {terminalOpen && (
            <Terminal onClose={() => setTerminalOpen(false)} />
          )}
        </div>

        {/* Agent sidebar */}
        {agentSidebarOpen && (
          <AgentSidebar onClose={() => setAgentSidebarOpen(false)} />
        )}
      </div>

      {/* Status bar */}
      <StatusBar
        onToggleTerminal={() => setTerminalOpen((v) => !v)}
      />
    </div>
  );
}
