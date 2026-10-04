import { describe, it, expect } from 'vitest';
import {
  uiFontScale,
  fontTokenForRole,
  isSpacingRhythm,
  auditTokens,
  COLOR_TOKENS,
  isColorToken,
  fontScaleCssVars,
  DEFAULT_UI_FONT_SIZE,
} from '../src/tokens/index.js';
import {
  darkTheme,
  lightTheme,
  validateTheme,
  themeContrastChecks,
  createCustomTheme,
  resolveThemeMode,
  themeToCssVars,
} from '../src/themes/index.js';
import { contrastRatio, gradeContrast, parseHex, relativeLuminance } from '../src/themes/contrast.js';
import {
  containerRadius,
  controlRadius,
  nextRadiusLevel,
  menuRadius,
  dialogRadius,
  allowsFullRadius,
  auditRadius,
} from '../src/components/radius.js';
import {
  defaultWorkspace,
  resizeSplit,
  normalizeSizes,
  toggleRegion,
  handlesFor,
  frameSizes,
  gapTotal,
  frameClasses,
} from '../src/layout/index.js';
import { PANEL_GAP_PX } from '../src/tokens/index.js';
import {
  agentColor,
  AGENT_PALETTE,
  marchingDashOffset,
  layoutTimeline,
  railToken,
  compileFeedbackLamp,
  summarizeWorkflow,
  STATION_LAMP_TOKENS,
  type WorkflowStation,
} from '../src/workflow-timeline/index.js';
import {
  breakpointFor,
  layoutProfile,
  availableWorkflows,
  CORE_WORKFLOWS,
} from '../src/responsive/index.js';
import {
  normalizeChord,
  formatChord,
  KeyboardRegistry,
  searchCommands,
  fuzzyScore,
  DEFAULT_COMMANDS,
  defaultRegistry,
} from '../src/keyboard/index.js';
import {
  auditContrast,
  describeStatus,
  estimateLabelWidth,
  fitsAllLocales,
  iconOnlyProps,
  FOCUS_RING_CLASSES,
} from '../src/a11y/index.js';
import {
  createBuilder,
  dropNode,
  removeNode,
  findNode,
  generateJsx,
  createNode,
  widgetSpec,
  constraintsFor,
} from '../src/gui-builder/index.js';

// ─── Phase 8.1 — Design tokens ──────────────────────────────────────────────

describe('design tokens (Phase 8.1)', () => {
  it('computes the text-ui-* scale from the appearance base', () => {
    const scale = uiFontScale(14);
    expect(scale['text-ui-xl']).toBe(18);
    expect(scale['text-ui-lg']).toBe(16);
    expect(scale['text-ui-base']).toBe(14);
    expect(scale['text-ui-caption']).toBe(13);
    expect(scale['text-ui-sm']).toBe(12);
    expect(scale['text-ui-xs']).toBe(10);
    expect(scale['text-ui-2xs']).toBe(9);

    // Appearance setting changes only --ui-font-size; deltas stay fixed.
    const big = uiFontScale(16);
    expect(big['text-ui-base']).toBe(16);
    expect(big['text-ui-xl']).toBe(20);
    expect(big['text-ui-xs']).toBe(12);
  });

  it('maps type roles to font tokens', () => {
    expect(fontTokenForRole('heading-1')).toBe('text-ui-xl');
    expect(fontTokenForRole('heading-2')).toBe('text-ui-lg');
    expect(fontTokenForRole('heading-6')).toBe('text-ui-base');
    expect(fontTokenForRole('tooltip-shortcut')).toBe('text-ui-xs');
    expect(fontTokenForRole('badge')).toBe('text-ui-xs');
  });

  it('enforces the 4px spacing rhythm', () => {
    expect(isSpacingRhythm(4)).toBe(true);
    expect(isSpacingRhythm(16)).toBe(true);
    expect(isSpacingRhythm(6)).toBe(false);
    expect(isSpacingRhythm(3)).toBe(false);
    expect(isSpacingRhythm(-4)).toBe(false);
  });

  it('lints ad-hoc colors, font sizes, and radii', () => {
    const bad = 'bg-[#141414] text-[13px] rounded';
    const violations = auditTokens(bad);
    expect(violations.some((v) => v.kind === 'color')).toBe(true);
    expect(violations.some((v) => v.kind === 'font-size')).toBe(true);
    expect(violations.some((v) => v.kind === 'radius')).toBe(true);

    expect(auditTokens('bg-[var(--color-card)] text-ui-base rounded-lg')).toEqual([]);
    expect(auditTokens('text-sm')).toHaveLength(1); // built-in size is a defect
    expect(auditTokens('rgba(0,0,0,0.5)').some((v) => v.kind === 'color')).toBe(true);
  });

  it('exposes the canonical color token list', () => {
    expect(COLOR_TOKENS).toContain('background');
    expect(COLOR_TOKENS).toContain('foreground-subtle');
    expect(COLOR_TOKENS).toContain('workflow-trace-strong');
    expect(COLOR_TOKENS).toContain('diff-added');
    expect(isColorToken('card')).toBe(true);
    expect(isColorToken('not-a-token')).toBe(false);
    // no duplicates
    expect(new Set(COLOR_TOKENS).size).toBe(COLOR_TOKENS.length);
  });

  it('emits font scale CSS variables', () => {
    const css = fontScaleCssVars(14);
    expect(css).toContain('--ui-base: 14px');
    expect(css).toContain('--ui-xl: 18px');
    expect(DEFAULT_UI_FONT_SIZE).toBe(14);
  });
});

// ─── Phase 8.2 — Themes ─────────────────────────────────────────────────────

describe('themes & contrast (Phase 8.2)', () => {
  it('computes WCAG relative luminance and contrast ratios', () => {
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5);
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
    expect(parseHex('#fff')).toEqual([255, 255, 255]);
    expect(parseHex('#0d0d0d')).toEqual([13, 13, 13]);
    expect(() => parseHex('nope')).toThrow();
  });

  it('grades contrast against WCAG thresholds', () => {
    expect(gradeContrast(21)).toBe('AAA');
    expect(gradeContrast(4.6)).toBe('AA');
    expect(gradeContrast(3.2)).toBe('AA-large');
    expect(gradeContrast(1.5)).toBe('fail');
  });

  it('dark theme passes the full contrast matrix', () => {
    const failures = validateTheme(darkTheme);
    expect(failures.map((f) => `${f.name} (${f.ratio})`)).toEqual([]);
  });

  it('light theme passes the full contrast matrix', () => {
    const failures = validateTheme(lightTheme);
    expect(failures.map((f) => `${f.name} (${f.ratio})`)).toEqual([]);
  });

  it('runs a non-trivial number of contrast checks per theme', () => {
    const checks = themeContrastChecks(darkTheme);
    expect(checks.length).toBeGreaterThan(40);
    expect(checks.every((c) => typeof c.ratio === 'number')).toBe(true);
  });

  it('custom themes validate or throw', () => {
    const custom = createCustomTheme('LORD Midnight', darkTheme, {
      background: '#000000',
      brand: '#e0c090',
    });
    expect(custom.mode).toBe('custom');
    expect(custom.tokens.background).toBe('#000000');
    expect(validateTheme(custom)).toEqual([]);

    expect(() => createCustomTheme('Bad', darkTheme, { not_a_token: '#fff' } as never)).toThrow(
      /Unknown color token/,
    );
    // Break foreground/background contrast → must throw.
    expect(() => createCustomTheme('Broken', darkTheme, { foreground: '#1a1a1a' })).toThrow(
      /fails contrast validation/,
    );
  });

  it('resolves system mode against the OS preference', () => {
    expect(resolveThemeMode('system', true)).toBe(darkTheme);
    expect(resolveThemeMode('system', false)).toBe(lightTheme);
    expect(resolveThemeMode('light', true)).toBe(lightTheme);
    expect(resolveThemeMode('dark', false)).toBe(darkTheme);
  });

  it('emits every color token as a CSS variable (instant re-skin)', () => {
    const css = themeToCssVars(darkTheme, '[data-theme="dark"]');
    expect(css).toContain('[data-theme="dark"] {');
    expect(css).toContain('--color-background: #0d0d0d;');
    expect(css).toContain('--ui-font-size: 14px;');
    for (const token of COLOR_TOKENS) {
      expect(css).toContain(`--color-${token}:`);
    }
    // light and dark emit identical variable *names* — only values change,
    // so switching themes cannot cause layout shift.
    const lightCss = themeToCssVars(lightTheme);
    for (const token of COLOR_TOKENS) {
      expect(lightCss).toContain(`--color-${token}:`);
    }
  });
});

// ─── Phase 8.4 — Radius hierarchy ───────────────────────────────────────────

describe('radius nesting hierarchy (Phase 8.4)', () => {
  it('steps down xl → lg → md → sm by container depth', () => {
    expect(containerRadius(0)).toBe('rounded-xl');
    expect(containerRadius(1)).toBe('rounded-lg');
    expect(containerRadius(2)).toBe('rounded-md');
    expect(containerRadius(3)).toBe('rounded-sm');
    expect(containerRadius(99)).toBe('rounded-sm'); // floor
    expect(() => containerRadius(-1)).toThrow();
  });

  it('derives the next level from the parent radius', () => {
    expect(nextRadiusLevel(null)).toBe('rounded-xl');
    expect(nextRadiusLevel('rounded-xl')).toBe('rounded-lg');
    expect(nextRadiusLevel('rounded-md')).toBe('rounded-sm');
    expect(nextRadiusLevel('rounded-sm')).toBe('rounded-sm');
  });

  it('applies the basic-control radius table', () => {
    expect(controlRadius('none')).toBe('rounded-lg');
    expect(controlRadius('rounded-xl')).toBe('rounded-lg');
    expect(controlRadius('rounded-lg')).toBe('rounded-md');
    expect(controlRadius('rounded-md')).toBe('rounded-sm');
    expect(controlRadius('rounded-sm')).toBe('rounded-sm');
  });

  it('restarts overlays: menus rounded-lg, dialogs rounded-2xl, content back to xl', () => {
    expect(menuRadius('shell')).toBe('rounded-lg');
    expect(menuRadius('item')).toBe('rounded-md');
    expect(menuRadius('nested')).toBe('rounded-sm');
    expect(dialogRadius('shell')).toBe('rounded-2xl');
    expect(dialogRadius('content')).toBe('rounded-xl');
  });

  it('reserves rounded-full for deliberate shapes', () => {
    expect(allowsFullRadius('button')).toBe(false);
    expect(allowsFullRadius('tag')).toBe(false);
    expect(allowsFullRadius('avatar')).toBe(true);
    expect(allowsFullRadius('badge', true)).toBe(true);
  });

  it('audits applied radii against the hierarchy', () => {
    const { violations } = auditRadius([
      { component: 'card', depth: 0, applied: 'rounded-xl' },
      { component: 'nested-card', depth: 1, applied: 'rounded-lg' },
      { component: 'chat-input-shell', depth: 0, applied: 'rounded-2xl' }, // approved exception
      { component: 'menu', depth: 0, applied: 'rounded-lg', shell: 'menu' },
      { component: 'dialog', depth: 0, applied: 'rounded-2xl', shell: 'dialog' },
      { component: 'wrong', depth: 0, applied: 'rounded-sm' },
    ]);
    expect(violations).toEqual([
      { component: 'wrong', applied: 'rounded-sm', expected: 'rounded-xl' },
    ]);
  });
});

// ─── Phase 8.5 — Workspace layout ───────────────────────────────────────────

describe('workspace layout system (Phase 8.5)', () => {
  it('creates a three-pane default workspace with 4px gaps', () => {
    const ws = defaultWorkspace(1440);
    expect(ws.root.gap).toBe(PANEL_GAP_PX);
    expect(PANEL_GAP_PX).toBe(4);
    expect(ws.root.children.map((c) => c.id)).toEqual(['sidebar', 'center', 'agent']);
    expect(gapTotal(ws.root)).toBe(2 * PANEL_GAP_PX);
    const sum = ws.root.children.reduce((s, c) => s + c.size, 0);
    expect(sum).toBe(1440 - 8);
  });

  it('resizes a split and keeps sizes normalized', () => {
    const ws = defaultWorkspace(1440);
    const beforeSidebar = ws.root.children[0]!.size;
    const beforeCenter = ws.root.children[1]!.size;
    const resized = resizeSplit(ws.root, 0, 40); // sidebar grows into center
    expect(resized.children[0]!.size).toBe(beforeSidebar + 40);
    expect(resized.children[1]!.size).toBe(beforeCenter - 40);
    const sum = resized.children.reduce((s, c) => s + c.size, 0);
    expect(sum).toBe(1440 - 8);
  });

  it('clamps resize at min sizes', () => {
    const ws = defaultWorkspace(1440);
    const clamped = resizeSplit(ws.root, 0, 9999);
    expect(clamped.children[1]!.size).toBe(clamped.children[1]!.minSize);
    const back = resizeSplit(clamped, 0, -9999);
    expect(back.children[0]!.size).toBe(back.children[0]!.minSize);
  });

  it('normalizes sizes to the available extent', () => {
    const ws = defaultWorkspace(1440);
    const split = { ...ws.root, children: ws.root.children.map((c) => ({ ...c, size: c.size * 2 })) };
    const norm = normalizeSizes(split);
    const sum = norm.children.reduce((s, c) => s + c.size, 0);
    expect(Math.abs(sum - (1440 - gapTotal(norm)))).toBeLessThanOrEqual(2);
  });

  it('toggles collapsible regions on and off', () => {
    let ws = defaultWorkspace(1440);
    ws = toggleRegion(ws, 'agent');
    expect(ws.regions.agent).toBe(false);
    expect(ws.root.children.find((c) => c.id === 'agent')!.size).toBe(0);
    ws = toggleRegion(ws, 'agent');
    expect(ws.regions.agent).toBe(true);
    expect(ws.root.children.find((c) => c.id === 'agent')!.size).toBeGreaterThan(0);
  });

  it('exposes 4px resize handles in every gap', () => {
    const ws = defaultWorkspace(1440);
    const handles = handlesFor(ws.root);
    expect(handles).toHaveLength(2);
    expect(handles[0]!.hitArea).toBe(4);
    expect(handles[0]!.indicator).toBe(2);
    expect(handles[0]!.orientation).toBe('vertical');
    expect(handles[1]!.index).toBe(1);
  });

  it('gives scrollable frames their own overflow region', () => {
    const ws = defaultWorkspace(1440);
    const sizes = frameSizes(ws.root);
    expect(sizes.map((s) => s.id)).toEqual(['sidebar', 'center', 'agent']);
    const sidebar = frameClasses(ws.root.children[0]!);
    expect(sidebar).toContain('overflow-y-auto');
    expect(sidebar).toContain('min-h-0');
    const agent = frameClasses(ws.root.children[2]!);
    expect(agent).toContain('overflow-y-auto');
  });
});

// ─── Phase 8.6 — Workflow timeline ──────────────────────────────────────────

const WORKFLOW: WorkflowStation[] = [
  { id: 'plan', agent: 'Rayed', instanceIndex: 0, label: 'Plan', status: 'success', startMs: 0, endMs: 100, dependsOn: [] },
  { id: 'code', agent: 'Hans', instanceIndex: 1, label: 'Code', status: 'running', startMs: 100, dependsOn: ['plan'] },
  { id: 'test', agent: 'Hachi', instanceIndex: 2, label: 'Test', status: 'pending', startMs: 300, dependsOn: ['code'] },
  { id: 'deploy', agent: 'Leon', instanceIndex: 3, label: 'Deploy', status: 'pending', startMs: 500, dependsOn: ['code'] },
];

describe('workflow timeline (Phase 8.6)', () => {
  it('assigns the nine-color agent palette by instance index', () => {
    expect(AGENT_PALETTE).toHaveLength(9);
    expect(agentColor('Rayed', 0)).toBe(AGENT_PALETTE[0]);
    expect(agentColor('Hans', 1)).toBe(AGENT_PALETTE[1]);
    expect(agentColor('X', 9)).toBe(AGENT_PALETTE[0]); // wraps
    // deterministic name-hash fallback when no index
    expect(agentColor('Morpheus')).toBe(agentColor('Morpheus'));
    expect(AGENT_PALETTE).toContain(agentColor('Morpheus'));
  });

  it('maps station status to semantic lamp tokens', () => {
    expect(STATION_LAMP_TOKENS.success.lamp).toContain('--color-success');
    expect(STATION_LAMP_TOKENS.running.lamp).toContain('--color-warning');
    expect(STATION_LAMP_TOKENS.error.lamp).toContain('--color-destructive');
    expect(STATION_LAMP_TOKENS.pending.lamp).toContain('--color-workflow-trace');
    expect(STATION_LAMP_TOKENS['compile-feedback'].hollow).toBe(true);
  });

  it('compile-feedback hollow lamp never uses destructive', () => {
    expect(compileFeedbackLamp(false).stroke).toContain('--color-warning');
    expect(compileFeedbackLamp(true).stroke).toContain('--color-foreground-subtlest');
    expect(compileFeedbackLamp(false).stroke).not.toContain('destructive');
    expect(compileFeedbackLamp(true).hollow).toBe(true);
  });

  it('rail uses only trace / trace-strong (no third stroke color)', () => {
    expect(railToken(false)).toContain('--color-workflow-trace');
    expect(railToken(true)).toContain('--color-workflow-trace-strong');
  });

  it('marching dash offset advances smoothly and wraps', () => {
    const d0 = marchingDashOffset(0);
    const d1 = marchingDashOffset(16.67); // one 60fps frame
    const d2 = marchingDashOffset(33.34);
    // continuous motion: |Δ| ≈ speed * frame (1px/frame at 60px/s)
    expect(Math.abs(d1 - d0)).toBeLessThan(1.01);
    expect(d2).toBeLessThanOrEqual(0);
    // wraps within the dash length
    const wrapped = marchingDashOffset(10_000);
    expect(wrapped).toBeGreaterThanOrEqual(-8);
    expect(wrapped).toBeLessThanOrEqual(0);
    // different speeds change the rate
    expect(marchingDashOffset(1000, 8, 120)).not.toBe(marchingDashOffset(1000, 8, 60));
  });

  it('lays out stations by time with dependency lanes', () => {
    const layout = layoutTimeline(WORKFLOW, { pxPerMs: 0.1, nowMs: 200 });
    expect(layout.stations).toHaveLength(4);
    expect(layout.lanes).toBeGreaterThan(1); // parallel test/deploy branch
    const plan = layout.stations.find((s) => s.id === 'plan')!;
    const code = layout.stations.find((s) => s.id === 'code')!;
    expect(plan.lane).toBe(0);
    expect(code.lane).toBeGreaterThan(plan.lane);
    expect(code.x).toBeGreaterThan(plan.x);
    expect(layout.rails).toHaveLength(3);
    // completed parent edge is taken (strong)
    const planRail = layout.rails.find((r) => r.from === 'plan')!;
    expect(planRail.strong).toBe(true);
    expect(planRail.progress).toBe(1);
    expect(layout.width).toBeGreaterThan(0);
  });

  it('summarizes workflow state for the review strip', () => {
    const summary = summarizeWorkflow(WORKFLOW);
    expect(summary).toEqual({
      total: 4,
      running: 1,
      succeeded: 1,
      failed: 0,
      pending: 2,
      complete: false,
    });
    const done = summarizeWorkflow([
      ...WORKFLOW.map((s) => ({ ...s, status: 'success' as const, endMs: s.endMs ?? 600 })),
    ]);
    expect(done.complete).toBe(true);
  });
});

// ─── Phase 8.7 — Responsive ─────────────────────────────────────────────────

describe('responsive behavior (Phase 8.7)', () => {
  it('resolves breakpoints desktop-first', () => {
    expect(breakpointFor(320)).toBe('mobile');
    expect(breakpointFor(640)).toBe('tablet');
    expect(breakpointFor(1024)).toBe('desktop');
    expect(breakpointFor(1600)).toBe('wide');
  });

  it('produces a layout profile per breakpoint', () => {
    expect(layoutProfile(375).sidebarMode).toBe('drawer');
    expect(layoutProfile(375).singleColumn).toBe(true);
    expect(layoutProfile(800).sidebarMode).toBe('overlay');
    expect(layoutProfile(1280).sidebarMode).toBe('docked');
    expect(layoutProfile(1280).singleColumn).toBe(false);
    expect(layoutProfile(1280).compact).toBe(false);
  });

  it('never hides core workflows at any width', () => {
    for (const width of [320, 640, 1024, 1440, 2560]) {
      const flows = availableWorkflows(width);
      expect(flows).toEqual([...CORE_WORKFLOWS]);
      expect(flows).toContain('agent-chat');
      expect(flows).toContain('command-palette');
    }
  });
});

// ─── Phase 8.8 — Keyboard-first navigation ─────────────────────────────────

describe('keyboard-first navigation (Phase 8.8)', () => {
  it('normalizes and formats chords cross-platform', () => {
    expect(normalizeChord('Mod+Shift+P')).toBe('mod+shift+p');
    expect(normalizeChord('ctrl+ALT+k')).toBe('ctrl+alt+k');
    expect(normalizeChord('Cmd+S')).toBe('mod+s');
    expect(formatChord('mod+shift+p', 'other')).toBe('Ctrl+Shift+P');
    expect(formatChord('mod+s', 'mac')).toBe('⌘S');
    expect(formatChord('mod+shift+p', 'mac')).toBe('⌘⇧P');
  });

  it('fires single-chord commands immediately', () => {
    const kb = defaultRegistry();
    const cmd = kb.feed('Mod+S');
    expect(cmd).toMatchObject({ id: 'file.save' });
    expect(kb.feed('mod+p')).toMatchObject({ id: 'file.quickOpen' });
  });

  it('matches multi-key sequences and reports pending prefixes', () => {
    const kb = defaultRegistry();
    expect(kb.feed('g')).toBe('pending');
    expect(kb.feed('f')).toMatchObject({ id: 'file.open' });
    // sequence resets after an exact match — 'f' alone is a fresh input
    expect(kb.feed('f')).toBeNull();
  });

  it('resets on unmatched input', () => {
    const kb = defaultRegistry();
    expect(kb.feed('g')).toBe('pending');
    expect(kb.feed('z')).toBeNull();
    // sequence was reset — g again starts fresh
    expect(kb.feed('g')).toBe('pending');
    expect(kb.feed('c')).toMatchObject({ id: 'git.panel' });
  });

  it('provides which-key hints for the active prefix', () => {
    const kb = defaultRegistry();
    kb.feed('g');
    const hints = kb.hintsForPrefix();
    const keys = hints.map((h) => h.nextKey);
    expect(keys).toContain('f'); // open file
    expect(keys).toContain('c'); // source control
    expect(keys).toContain('b'); // branch
    expect(keys.length).toBeGreaterThan(3);
  });

  it('registers custom commands', () => {
    const kb = new KeyboardRegistry();
    kb.register({ id: 'x', title: 'Thing', keys: ['mod+j'], group: 'view' });
    expect(kb.feed('Mod+J')).toMatchObject({ id: 'x' });
    expect(kb.get('x')!.keys).toEqual(['mod+j']);
  });

  it('fuzzy-searches the palette', () => {
    expect(fuzzyScore('save', 'Save File')).toBeGreaterThan(0);
    expect(fuzzyScore('svf', 'Save File')).toBeGreaterThan(0); // subsequence
    expect(fuzzyScore('zzz', 'Save File')).toBe(-1);

    const results = searchCommands(DEFAULT_COMMANDS, 'theme');
    expect(results[0]!.id).toBe('view.theme');
    expect(searchCommands(DEFAULT_COMMANDS, '')).toHaveLength(DEFAULT_COMMANDS.length);
    expect(searchCommands(DEFAULT_COMMANDS, 'commit')[0]!.id).toBe('git.commit');
  });

  it('covers a full coding workflow with defaults', () => {
    const groups = new Set(DEFAULT_COMMANDS.map((c) => c.group));
    for (const g of ['file', 'edit', 'view', 'nav', 'git', 'agent', 'terminal', 'help']) {
      expect(groups.has(g as never)).toBe(true);
    }
    // palette itself is keyboard-reachable
    expect(DEFAULT_COMMANDS.find((c) => c.id === 'palette.show')!.keys).toEqual(['mod+shift+p']);
  });
});

// ─── Phase 8.9 — Accessibility & i18n ───────────────────────────────────────

describe('accessibility & i18n (Phase 8.9)', () => {
  it('audits contrast pairs with correct thresholds', () => {
    const checks = auditContrast([
      { name: 'white/black', fg: '#ffffff', bg: '#000000' },
      { name: 'gray/white', fg: '#999999', bg: '#ffffff' },
      { name: 'ui border', fg: '#949494', bg: '#ffffff', kind: 'ui' },
    ]);
    expect(checks[0]!.pass).toBe(true);
    expect(checks[0]!.min).toBe(4.5);
    expect(checks[1]!.pass).toBe(false); // 2.85:1 fails AA text
    expect(checks[2]!.min).toBe(3);
  });

  it('focus ring classes reference semantic tokens', () => {
    expect(FOCUS_RING_CLASSES).toContain('var(--color-primary)');
    expect(FOCUS_RING_CLASSES).toContain('focus-visible:ring-2');
  });

  it('status descriptors always pair color with text and an icon', () => {
    const s = describeStatus('success', 'All tests passed');
    expect(s.label).toBe('All tests passed');
    expect(s.icon).toBe('✓');
    expect(s.colorToken).toContain('--color-success');
    expect(s.foregroundToken).toContain('--color-success-foreground');

    const warn = describeStatus('warning', 'Running');
    expect(warn.icon).toBe('⚠');
    expect(describeStatus('destructive', 'Failed').icon).toBe('✕');
    expect(describeStatus('idle', 'Paused').icon).toBe('⏸');
  });

  it('estimates translation expansion and flags tight layouts', () => {
    const en = estimateLabelWidth('Settings', 13, 'en');
    const de = estimateLabelWidth('Settings', 13, 'de');
    expect(de).toBeGreaterThan(en); // German expands

    const tight = fitsAllLocales('Settings', 13, en); // English-width slot only
    expect(tight.fits).toBe(false); // German expansion overflows
    expect(tight.worst.locale).toBe('de');

    const tooSmall = fitsAllLocales('Settings', 13, 10);
    expect(tooSmall.fits).toBe(false);

    const wide = fitsAllLocales('Settings', 13, 500);
    expect(wide.fits).toBe(true);
  });

  it('requires accessible names on icon-only controls', () => {
    expect(iconOnlyProps('Close')).toEqual({ 'aria-label': 'Close', title: 'Close' });
    expect(() => iconOnlyProps('  ')).toThrow();
  });
});

// ─── Phase 8.10 — Visual GUI builder ────────────────────────────────────────

describe('visual GUI builder (Phase 8.10)', () => {
  it('exposes the widget catalogue with container rules', () => {
    expect(widgetSpec('card').container).toBe(true);
    expect(widgetSpec('button').container).toBe(false);
    expect(widgetSpec('card').accepts).toContain('button');
    expect(() => widgetSpec('nope' as never)).toThrow();
    expect(constraintsFor('input').minWidth).toBe(160);
    expect(constraintsFor('label').grow).toBe(0);
  });

  it('builds and drops widgets into containers', () => {
    let tree = createBuilder();
    const rootId = tree.root.id;
    const drop = dropNode(tree, rootId, 0, { kind: 'column' });
    expect(drop.ok).toBe(true);
    tree = drop.tree;
    const colId = tree.root.children[0]!.id;

    const btn = dropNode(tree, colId, 0, { kind: 'button' });
    expect(btn.ok).toBe(true);
    tree = btn.tree;
    expect(findNode(tree.root, colId)!.children).toHaveLength(1);
    expect(tree.selectedId).toBe(btn.tree.selectedId);
  });

  it('rejects drops that violate constraints', () => {
    const tree = createBuilder();
    const rootId = tree.root.id;
    // leaf cannot accept children
    expect(dropNode(tree, 'button-x', 0, { kind: 'label' }).ok).toBe(false);
    // unknown target
    expect(dropNode(tree, 'missing', 0, { kind: 'label' }).ok).toBe(false);
    void rootId;
  });

  it('enforces accepts lists (card does not take a dialog)', () => {
    let tree = createBuilder();
    const col = dropNode(tree, tree.root.id, 0, { kind: 'card' });
    tree = col.tree;
    const cardId = tree.root.children[0]!.id;
    const bad = dropNode(tree, cardId, 0, { kind: 'dialog' });
    expect(bad.ok).toBe(false);
    expect(bad.reason).toContain('accepts');
    const good = dropNode(tree, cardId, 0, { kind: 'label' });
    expect(good.ok).toBe(true);
  });

  it('moves nodes without creating cycles', () => {
    let tree = createBuilder();
    tree = dropNode(tree, tree.root.id, 0, { kind: 'panel' }).tree;
    const panelId = tree.root.children[0]!.id;
    tree = dropNode(tree, panelId, 0, { kind: 'column' }).tree;
    const colId = findNode(tree.root, panelId)!.children[0]!.id;

    // drop panel into its own descendant → cycle rejected
    const cycle = dropNode(tree, colId, 0, { kind: 'panel', existingId: panelId });
    expect(cycle.ok).toBe(false);
    expect(cycle.reason).toContain('descendant');

    // move panel to root — allowed
    const move = dropNode(tree, tree.root.id, 1, { kind: 'panel', existingId: panelId });
    expect(move.ok).toBe(true);
    // old position removed, new position added (no duplicates)
    expect(move.tree.root.children.filter((c) => c.id === panelId)).toHaveLength(1);
  });

  it('removes nodes but never the root', () => {
    let tree = createBuilder();
    tree = dropNode(tree, tree.root.id, 0, { kind: 'label' }).tree;
    const labelId = tree.root.children[0]!.id;
    const after = removeNode(tree, labelId);
    expect(after.root.children).toHaveLength(0);
    expect(after.selectedId).toBeNull();
    const same = removeNode(after, after.root.id);
    expect(same.root.id).toBe(after.root.id);
  });

  it('generates token-only JSX (passes the token lint by construction)', () => {
    let tree = createBuilder();
    tree = dropNode(tree, tree.root.id, 0, { kind: 'card' }).tree;
    const card = findNode(tree.root, tree.root.children[0]!.id)!;
    tree = dropNode(tree, card.id, 0, { kind: 'button' }).tree;
    const withButton = findNode(tree.root, card.id)!;
    tree = dropNode(tree, withButton.id, 1, { kind: 'input' }).tree;

    const jsx = generateJsx(tree);
    expect(jsx).toContain('<div');
    expect(jsx).toContain('bg-[var(--color-card)]');
    expect(jsx).toContain('bg-[var(--color-primary)]');
    expect(jsx).toContain('text-ui-base');
    // radius hierarchy applied: card xl → controls step down
    expect(jsx).toContain('rounded-xl');
    expect(jsx).toContain('rounded-lg');
    // zero ad-hoc values
    const violations = auditTokens(jsx);
    expect(violations).toEqual([]);
  });

  it('escapes text content in generated JSX', () => {
    const tree = {
      root: { ...createNode('label', '<script>"x"</script>'), children: [] },
      selectedId: null,
    };
    const jsx = generateJsx(tree);
    expect(jsx).not.toContain('<script>');
    expect(jsx).toContain('&lt;script&gt;');
  });

  it('generates self-closing inputs with placeholders', () => {
    const tree = {
      root: { ...createNode('input', 'Search files…'), children: [] },
      selectedId: null,
    };
    const jsx = generateJsx(tree);
    expect(jsx).toContain('<input');
    expect(jsx).toContain('placeholder="Search files…"');
    expect(jsx).toContain('/>');
  });
});
