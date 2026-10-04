// One-off Phase 8 token migration codemod for apps/web components.
// Run: node scripts/migrate-phase8-tokens.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  'apps/web/src/components/ActivityBar.tsx',
  'apps/web/src/components/AgentSidebar.tsx',
  'apps/web/src/components/EditorArea.tsx',
  'apps/web/src/components/IDEShell.tsx',
  'apps/web/src/components/Sidebar.tsx',
  'apps/web/src/components/StatusBar.tsx',
  'apps/web/src/components/Terminal.tsx',
].map((f) => join(root, f));

// Context-dependent replacements FIRST (exact strings with surroundings).
const precise = [
  // AgentSidebar: assistant/user chat bubbles are cards, not headers.
  ['bg-[#1a1a1a] text-[#d4d4d4] border border-[#2d2d2d]', 'bg-card text-foreground border border-border'],
  // AgentSidebar: active session tab uses selected surface.
  ["'text-[#d4d4d4] bg-[#2a2d2e]'", "'text-foreground bg-selected'"],
  // AgentSidebar: user bubble = secondary surface.
  ["'bg-[#2a2d2e] text-[#d4d4d4]'", "'bg-secondary text-foreground'"],
  // AgentSidebar: composer container + Sidebar inputs are inputs.
  ['bg-[#1e1e1e] border border-[#3d3d3d] rounded-lg px-3 py-2 focus-within:border-[#555]',
    'bg-input border border-input-border rounded-2xl px-3 py-2 focus-within:border-input-border-hover'],
  ['w-full bg-[#1e1e1e] border border-[#3d3d3d] rounded px-2 py-1.5 text-sm text-[#d4d4d4] placeholder-[#6e6e6e] focus:outline-none focus:border-[#c8a97e]',
    'w-full bg-input border border-input-border rounded-lg px-2 py-1.5 text-ui-base text-foreground placeholder-foreground-subtlest outline-none focus:border-input-border-focused'],
  // AgentSidebar: agent picker dropdown is a menu overlay.
  ['w-44 bg-[#1e1e1e] border border-[#3d3d3d] rounded shadow-lg z-20 py-1',
    'w-44 bg-menu border border-popover-border rounded-lg shadow-md z-20 py-1'],
  // AgentSidebar: skill chips (option-like rows).
  ['px-2 py-1 text-[10px] rounded border border-[#3d3d3d] text-[#858585] hover:text-[#d4d4d4] hover:border-[#555]',
    'px-2 py-1 text-ui-xs rounded-md border border-border-hover text-foreground-subtle hover:text-foreground hover:border-border-hover'],
  ['px-1.5 py-0.5 text-[10px] rounded border border-[#3d3d3d] text-[#858585] hover:text-[#d4d4d4] hover:border-[#555]',
    'px-1.5 py-0.5 text-ui-xs rounded-md border border-border-hover text-foreground-subtle hover:text-foreground hover:border-border-hover'],
  // EditorArea: editor surface + active tab.
  ['bg-[#1e1e1e]">\n      {/* Tab bar */}', 'bg-panel">\n      {/* Tab bar */}'],
  ["? 'bg-[#1e1e1e] text-[#d4d4d4] border-t border-t-[#c8a97e]'", "? 'bg-panel text-foreground border-t border-t-brand'"],
  [": 'bg-[#181818] text-[#858585] hover:text-[#d4d4d4]'", ": 'bg-background-alt text-foreground-subtle hover:text-foreground'"],
  // Send button states (AgentSidebar): handled in the component rewrite pass.
  ['style={{ backgroundColor: input.trim() && !isStreaming ? meta.color : \'#3d3d3d\' }}',
    'style={input.trim() && !isStreaming ? { backgroundColor: meta.color } : undefined}'],
  ['<Send size={13} className="text-[#0d0d0d]" />', '<Send size={13} style={{ color: PALETTE_INK }} />'],
  ['<Loader2 size={13} className="animate-spin text-white" />', '<Loader2 size={13} className="animate-spin text-foreground" />'],
  // Disabled send button gets the secondary surface via className.
  ['className="shrink-0 w-7 h-7 rounded flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed"',
    'className="shrink-0 w-7 h-7 rounded-md flex items-center justify-center transition-colors bg-secondary disabled:opacity-30 disabled:cursor-not-allowed"'],
];

// Global class-token replacements (inner pattern — prefix-agnostic).
const global_ = [
  ['bg-[#0d0d0d]', 'bg-background'],
  ['bg-[#141414]', 'bg-sidebar'],
  ['bg-[#1a1a1a]', 'bg-header'],
  ['bg-[#181818]', 'bg-background-alt'],
  ['bg-[#1e1e1e]', 'bg-input'],
  ['bg-[#2a2d2e]', 'bg-surface-hover'],
  ['bg-[#c8a97e1a]', 'bg-accent'],
  ['bg-[#c8a97e]', 'bg-brand'],
  ['bg-[#4ec994]', 'bg-success'],
  ['border-[#2d2d2d]', 'border-border'],
  ['border-[#3d3d3d]', 'border-border-hover'],
  ['border-t-[#c8a97e]', 'border-t-brand'],
  ['border-[#c8a97e]', 'border-brand'],
  ['focus:border-[#c8a97e]', 'focus:border-input-border-focused'],
  ['text-[#d4d4d4]', 'text-foreground'],
  ['text-[#cccccc]', 'text-foreground'],
  ['text-[#858585]', 'text-foreground-subtle'],
  ['text-[#555]', 'text-foreground-subtlest'],
  ['text-[#444]', 'text-foreground-subtlest'],
  ['text-[#6e6e6e]', 'text-foreground-subtlest'],
  ['text-[#c8a97e]', 'text-brand'],
  ['text-[#dcb67a]', 'text-brand'],
  ['text-[#f44747]', 'text-destructive'],
  ['text-[#4ec994]', 'text-success'],
  ['text-[#7fb0d4]', 'text-icon-blue'],
  ['placeholder-[#555]', 'placeholder-foreground-subtlest'],
  ['placeholder-[#6e6e6e]', 'placeholder-foreground-subtlest'],
  ['text-[10px]', 'text-ui-xs'],
  ['text-[11px]', 'text-ui-xs'],
  ['text-[12px]', 'text-ui-sm'],
  ['text-[13px]', 'text-ui-base'],
  ['text-[14px]', 'text-ui-base'],
  ['\\btext-xs\\b', 'text-ui-sm'],
  ['\\btext-sm\\b', 'text-ui-base'],
];

for (const file of files) {
  let src = readFileSync(file, 'utf8');
  for (const [from, to] of precise) src = src.split(from).join(to);
  for (const [from, to] of global_) {
    const pattern = from.startsWith('\\b') ? new RegExp(from, 'g') : from;
    src = typeof pattern === 'string' ? src.split(pattern).join(to) : src.replace(pattern, to);
  }
  writeFileSync(file, src);
  console.log('migrated', file.replace(root + '/', ''));
}
