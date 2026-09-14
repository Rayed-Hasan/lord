// LORD IDE — Left Sidebar (explorer, search, git, extensions)

'use client';

import React from 'react';
import { ChevronRight, ChevronDown, FileCode2, Folder, FolderOpen } from 'lucide-react';

type SidebarPanel = 'explorer' | 'search' | 'git' | 'extensions';

interface SidebarProps {
  panel: SidebarPanel;
}

// Placeholder file tree for UI preview
const MOCK_FILES = [
  { name: 'lord-ide', type: 'folder', open: true, depth: 0 },
  { name: 'packages', type: 'folder', open: true, depth: 1 },
  { name: 'agent-runtime', type: 'folder', open: false, depth: 2 },
  { name: 'core', type: 'folder', open: false, depth: 2 },
  { name: 'mcp-hub', type: 'folder', open: false, depth: 2 },
  { name: 'apps', type: 'folder', open: false, depth: 1 },
  { name: 'README.md', type: 'file', depth: 1 },
  { name: 'package.json', type: 'file', depth: 1 },
];

export function Sidebar({ panel }: SidebarProps) {
  return (
    <div className="w-64 bg-[#141414] border-r border-[#2d2d2d] flex flex-col overflow-hidden shrink-0">
      {/* Panel header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#2d2d2d]">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-[#858585]">
          {panel === 'explorer' && 'Explorer'}
          {panel === 'search' && 'Search'}
          {panel === 'git' && 'Source Control'}
          {panel === 'extensions' && 'Extensions'}
        </span>
      </div>

      {/* Panel content */}
      <div className="flex-1 overflow-y-auto py-1">
        {panel === 'explorer' && <FileExplorer />}
        {panel === 'search' && <SearchPanel />}
        {panel === 'git' && <GitPanel />}
        {panel === 'extensions' && <ExtensionsPanel />}
      </div>
    </div>
  );
}

function FileExplorer() {
  return (
    <div className="select-none">
      {MOCK_FILES.map((item, i) => (
        <div
          key={i}
          style={{ paddingLeft: `${8 + item.depth * 12}px` }}
          className="flex items-center gap-1 h-6 text-sm text-[#cccccc] hover:bg-[#2a2d2e] cursor-pointer px-1"
        >
          {item.type === 'folder' ? (
            item.open ? (
              <>
                <ChevronDown size={12} className="text-[#858585] shrink-0" />
                <FolderOpen size={14} className="text-[#dcb67a] shrink-0" />
              </>
            ) : (
              <>
                <ChevronRight size={12} className="text-[#858585] shrink-0" />
                <Folder size={14} className="text-[#dcb67a] shrink-0" />
              </>
            )
          ) : (
            <>
              <span className="w-3 shrink-0" />
              <FileCode2 size={14} className="text-[#7fb0d4] shrink-0" />
            </>
          )}
          <span className="truncate text-[13px]">{item.name}</span>
        </div>
      ))}
    </div>
  );
}

function SearchPanel() {
  return (
    <div className="p-3">
      <input
        type="text"
        placeholder="Search files..."
        className="w-full bg-[#1e1e1e] border border-[#3d3d3d] rounded px-2 py-1.5 text-sm text-[#d4d4d4] placeholder-[#6e6e6e] focus:outline-none focus:border-[#c8a97e]"
        aria-label="Search files"
      />
      <p className="mt-3 text-xs text-[#858585]">Type to search across all files in the workspace.</p>
    </div>
  );
}

function GitPanel() {
  return (
    <div className="p-3">
      <p className="text-xs text-[#858585]">Source control powered by Git.</p>
      <div className="mt-3 flex flex-col gap-1">
        <div className="flex items-center gap-2 text-xs text-[#d4d4d4]">
          <span className="w-2 h-2 rounded-full bg-[#4ec994]" />
          main
        </div>
        <p className="text-xs text-[#858585] mt-1">No uncommitted changes.</p>
      </div>
    </div>
  );
}

function ExtensionsPanel() {
  return (
    <div className="p-3">
      <input
        type="text"
        placeholder="Search extensions..."
        className="w-full bg-[#1e1e1e] border border-[#3d3d3d] rounded px-2 py-1.5 text-sm text-[#d4d4d4] placeholder-[#6e6e6e] focus:outline-none focus:border-[#c8a97e]"
        aria-label="Search extensions"
      />
      <p className="mt-3 text-xs text-[#858585]">Browse and install LORD IDE extensions.</p>
    </div>
  );
}
