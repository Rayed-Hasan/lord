// LORD IDE — Workflow Timeline Visualization (Phase 8.6)
// Real-time agent execution DAG rendered as a horizontal timeline: station
// lamps, marching-stroke rail, agent pills with the fixed nine-color avatar
// palette (assigned by instance index, name-hash fallback — never status),
// and compile-feedback hollow lamps. Pure model + frame math — the renderer
// paints SVG at 60fps from `marchingDashOffset`.
// ZCode workflow timeline (trace/trace-strong, station lamps) inspired.

export type StationStatus =
  | 'pending' // not yet taken — trace color
  | 'running' // control has passed — warning lamp + marching stroke
  | 'success'
  | 'error'
  | 'compile-feedback'; // hollow lamp: warning while latest, subtlest once superseded

export interface WorkflowStation {
  id: string;
  /** Agent executing this station (Rayed, Ray, Hans, …). */
  agent: string;
  /** Instance index for avatar color assignment (0-8, wraps by hash). */
  instanceIndex: number;
  label: string;
  status: StationStatus;
  /** Start offset from workflow origin (ms). */
  startMs: number;
  /** End offset (ms); absent while running. */
  endMs?: number;
  dependsOn: string[];
  /** A newer draft exists (compile-feedback hollow lamp fades). */
  superseded?: boolean;
}

/**
 * Fixed nine-color agent avatar palette. Assigned by instance index
 * (name-hash fallback) and NEVER used to encode status.
 */
export const AGENT_PALETTE = [
  '#c8a97e', // gold
  '#7fb0d4', // blue
  '#4ec994', // green
  '#a78bfa', // purple
  '#f97316', // orange
  '#f472b6', // pink
  '#22d3ee', // cyan
  '#facc15', // yellow
  '#94a3b8', // slate
] as const;

/**
 * Ink for icons/text drawn *on* the agent palette (send buttons, avatars).
 * The palette colors are fixed mid-tones, so the ink is fixed dark in both
 * themes — never derived from theme tokens.
 */
export const PALETTE_INK = '#0d0d0d';

/** Stable hash for name → palette index fallback. */
export function nameHash(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h;
}

/** Avatar color: instance index first, deterministic name-hash fallback. */
export function agentColor(agent: string, instanceIndex?: number): string {
  const idx =
    instanceIndex !== undefined && instanceIndex >= 0
      ? instanceIndex % AGENT_PALETTE.length
      : nameHash(agent) % AGENT_PALETTE.length;
  return AGENT_PALETTE[idx]!;
}

/** Token names — the renderer reads CSS variables, never raw hex. */
export const STATION_LAMP_TOKENS: Record<StationStatus, { lamp: string; hollow?: boolean }> = {
  pending: { lamp: 'var(--color-workflow-trace)' },
  running: { lamp: 'var(--color-warning)' },
  success: { lamp: 'var(--color-success)' },
  error: { lamp: 'var(--color-destructive)' },
  'compile-feedback': { lamp: 'var(--color-warning)', hollow: true },
};

/**
 * Compile-feedback hollow lamp: `warning` while it is the latest draft,
 * `foreground-subtlest` once a newer draft exists. Never destructive —
 * destructive belongs to a run that errored.
 */
export function compileFeedbackLamp(superseded: boolean): { stroke: string; hollow: true } {
  return {
    stroke: superseded ? 'var(--color-foreground-subtlest)' : 'var(--color-warning)',
    hollow: true,
  };
}

export interface RailSegment {
  from: string;
  to: string;
  /** 0-1 completion of the edge (control passed). */
  progress: number;
  /** Rail is drawn in trace or trace-strong. */
  strong: boolean;
}

/**
 * Rail/arc stroke ramp: `workflow-trace` for edges not yet taken,
 * `workflow-trace-strong` once control has passed. The marching segment
 * overlays `--color-warning` dashes — there is no third stroke color.
 */
export function railToken(taken: boolean): string {
  return taken ? 'var(--color-workflow-trace-strong)' : 'var(--color-workflow-trace)';
}

/**
 * Marching-stroke dash offset for the running edge, given elapsed ms.
 * Pure function of time so animation is deterministic at any frame rate:
 * at 60fps (16.67ms/frame) consecutive frames advance by speed·16.67/1000.
 *
 * @param elapsedMs   ms since the edge started running
 * @param dashLength  dash + gap pair length in px
 * @param speedPxPerSec rail scroll speed (default 60px/s → ~1px/frame @60fps)
 */
export function marchingDashOffset(
  elapsedMs: number,
  dashLength = 8,
  speedPxPerSec = 60,
): number {
  const traveled = (elapsedMs / 1000) * speedPxPerSec;
  return -(traveled % dashLength);
}

/** Frame budget check: can this timeline render at 60fps for `n` stations? */
export function withinFrameBudget(stationCount: number, msPerFrame = 16.67): boolean {
  // Model math is O(n) per frame; budget 2ms of pure work at 60fps.
  return stationCount * 0.01 < msPerFrame * 0.12;
}

export interface TimelineLayout {
  stations: Array<{
    id: string;
    /** x position along the rail (px). */
    x: number;
    /** Lane (y) — parallel branches get separate lanes. */
    lane: number;
    /** Duration in ms (running stations use `nowMs`). */
    durationMs: number;
    status: StationStatus;
    agent: string;
    instanceIndex: number;
    label: string;
  }>;
  rails: RailSegment[];
  /** Total timeline extent (px). */
  width: number;
  lanes: number;
}

export interface LayoutOptions {
  /** px per ms of workflow time. */
  pxPerMs?: number;
  /** Station pill width (px). */
  stationWidth?: number;
  laneHeight?: number;
  /** Current time for running stations. */
  nowMs?: number;
}

/**
 * Lay stations out left-to-right by time, lanes assigned by dependency
 * depth so parallel branches stack vertically. Rails connect dependents.
 */
export function layoutTimeline(
  stations: WorkflowStation[],
  opts: LayoutOptions = {},
): TimelineLayout {
  const { pxPerMs = 0.12, stationWidth = 140, laneHeight = 56, nowMs = 0 } = opts;

  const laneOf = new Map<string, number>();
  const placed: TimelineLayout['stations'] = [];

  // lane = dependency depth: dependents sit one lane below their parents,
  // so parallel branches stack vertically while serial chains stay linear.
  for (const s of stations) {
    const lane = s.dependsOn.reduce(
      (max, dep) => Math.max(max, (laneOf.get(dep) ?? -1) + 1),
      0,
    );
    laneOf.set(s.id, lane);
    const end = s.endMs ?? (s.status === 'running' || s.status === 'pending' ? nowMs : s.startMs);
    placed.push({
      id: s.id,
      x: s.startMs * pxPerMs,
      lane,
      durationMs: Math.max(0, end - s.startMs),
      status: s.status,
      agent: s.agent,
      instanceIndex: s.instanceIndex,
      label: s.label,
    });
  }

  const rails: RailSegment[] = [];
  for (const s of stations) {
    for (const dep of s.dependsOn) {
      const from = stations.find((x) => x.id === dep);
      if (!from) continue;
      const fromDone = from.status === 'success';
      const fromEnd = from.endMs ?? nowMs;
      const span = Math.max(1, s.startMs - fromEnd);
      const progress = fromDone ? 1 : Math.max(0, Math.min(1, (nowMs - fromEnd) / span));
      rails.push({ from: dep, to: s.id, progress, strong: fromDone });
    }
  }

  const maxEnd = placed.reduce((max, p) => Math.max(max, p.x + stationWidth), 0);
  const lanes = placed.reduce((max, p) => Math.max(max, p.lane + 1), 1);

  return { stations: placed, rails, width: maxEnd, lanes: lanes * laneHeight };
}

/** Summary row for the timeline header (Rayed's review strip). */
export function summarizeWorkflow(stations: WorkflowStation[]): {
  total: number;
  running: number;
  succeeded: number;
  failed: number;
  pending: number;
  complete: boolean;
} {
  const running = stations.filter((s) => s.status === 'running').length;
  const succeeded = stations.filter((s) => s.status === 'success').length;
  const failed = stations.filter((s) => s.status === 'error').length;
  const pending = stations.filter((s) => s.status === 'pending').length;
  return {
    total: stations.length,
    running,
    succeeded,
    failed,
    pending,
    complete: stations.length > 0 && running === 0 && pending === 0,
  };
}
