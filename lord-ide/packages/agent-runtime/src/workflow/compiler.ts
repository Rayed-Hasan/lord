// LORD IDE — Dynamic Workflow DAG Compiler (Phase 2.2)
// Compiles a high-level goal into an executable directed acyclic graph of
// task nodes assigned to council agents. Includes validation (cycle
// detection, orphan edges), topological execution with parallel wavefronts,
// and lowering to a serializable plan.

import type { CouncilAgentName } from '../council/council.js';
import { routeToCouncil, getCouncilAgent } from '../council/council.js';

export interface WorkflowTask {
  id: string;
  title: string;
  description?: string;
  /** Agent responsible for execution. */
  assignee: CouncilAgentName;
  /** ids of tasks that must complete before this one starts. */
  dependsOn: string[];
}

export interface CompiledWorkflow {
  id: string;
  goal: string;
  tasks: WorkflowTask[];
  createdAt: number;
}

export type TaskState =
  | 'pending'
  | 'running'
  | 'waiting-review'
  | 'accepted'
  | 'refined'
  | 'rejected'
  | 'blocked';

export interface WorkflowTaskState {
  taskId: string;
  state: TaskState;
  result?: string;
  startedAt?: number;
  finishedAt?: number;
  failureReason?: string;
}

export interface WorkflowRun {
  workflowId: string;
  states: Map<string, WorkflowTaskState>;
  startedAt: number;
  finishedAt?: number;
}

export interface WorkflowTaskInput {
  title: string;
  description?: string;
  assignee?: CouncilAgentName;
  dependsOn?: string[];
}

export class WorkflowValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkflowValidationError';
  }
}

let workflowCounter = 0;

/**
 * Compile a goal + task list into a validated DAG. When `tasks` is omitted,
 * a single task is created and routed to the best council agent by keyword.
 */
export function compileWorkflow(goal: string, tasks?: WorkflowTaskInput[]): CompiledWorkflow {
  const id = `wf-${Date.now().toString(36)}-${++workflowCounter}`;

  if (!tasks || tasks.length === 0) {
    const assignee = routeToCouncil(goal);
    return {
      id,
      goal,
      createdAt: Date.now(),
      tasks: [
        {
          id: 't1',
          title: goal,
          assignee,
          dependsOn: [],
        },
      ],
    };
  }

  const compiled: WorkflowTask[] = tasks.map((t, i) => ({
    id: `t${i + 1}`,
    title: t.title,
    ...(t.description !== undefined ? { description: t.description } : {}),
    assignee: t.assignee ?? routeToCouncil(t.description ? `${t.title} ${t.description}` : t.title),
    dependsOn: t.dependsOn ?? [],
  }));

  validateWorkflow(compiled);

  return { id, goal, tasks: compiled, createdAt: Date.now() };
}

/** Throws WorkflowValidationError on unknown refs, cycles, or empty tasks. */
export function validateWorkflow(tasks: WorkflowTask[]): void {
  if (tasks.length === 0) {
    throw new WorkflowValidationError('Workflow has no tasks');
  }
  const ids = new Set(tasks.map((t) => t.id));
  for (const task of tasks) {
    for (const dep of task.dependsOn) {
      if (!ids.has(dep)) {
        throw new WorkflowValidationError(`Task '${task.id}' depends on unknown task '${dep}'`);
      }
    }
  }
  const { hasCycle, involved } = detectCycle(tasks);
  if (hasCycle) {
    throw new WorkflowValidationError(`Workflow contains a cycle involving: ${involved.join(', ')}`);
  }
}

/**
 * Kahn-style cycle detection. Returns `true` and the involved task ids when
 * a cycle exists; does NOT throw (validation decides policy).
 */
export function detectCycle(tasks: WorkflowTask[]): { hasCycle: boolean; involved: string[] } {
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const t of tasks) {
    indegree.set(t.id, t.dependsOn.length);
    for (const dep of t.dependsOn) {
      dependents.set(dep, [...(dependents.get(dep) ?? []), t.id]);
    }
  }

  let processed = 0;
  const queue = tasks.filter((t) => (indegree.get(t.id) ?? 0) === 0).map((t) => t.id);
  while (queue.length > 0) {
    const id = queue.shift()!;
    processed++;
    for (const next of dependents.get(id) ?? []) {
      const d = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, d);
      if (d === 0) queue.push(next);
    }
  }
  const hasCycle = processed < tasks.length;
  const involved = hasCycle
    ? tasks.filter((t) => (indegree.get(t.id) ?? 0) > 0).map((t) => t.id)
    : [];
  return { hasCycle, involved };
}

/**
 * Group tasks into parallel execution waves: wave 0 = no dependencies,
 * wave N = tasks whose deps all finish in waves < N.
 */
export function executionWaves(tasks: WorkflowTask[]): WorkflowTask[][] {
  validateWorkflow(tasks);
  const waves: WorkflowTask[][] = [];
  const done = new Set<string>();
  const remaining = [...tasks];

  while (remaining.length > 0) {
    const ready = remaining.filter((t) => t.dependsOn.every((d) => done.has(d)));
    if (ready.length === 0) {
      throw new WorkflowValidationError('Deadlock: no runnable tasks remain');
    }
    waves.push(ready);
    for (const t of ready) {
      done.add(t.id);
      remaining.splice(remaining.indexOf(t), 1);
    }
  }
  return waves;
}

/** Lower a compiled workflow to a serializable execution plan (JSON-safe). */
export function lowerToPlan(workflow: CompiledWorkflow): Record<string, unknown> {
  const waves = executionWaves(workflow.tasks);
  return {
    workflowId: workflow.id,
    goal: workflow.goal,
    createdAt: workflow.createdAt,
    waveCount: waves.length,
    waves: waves.map((wave, i) => ({
      index: i,
      parallel: wave.length > 1,
      tasks: wave.map((t) => ({
        id: t.id,
        title: t.title,
        assignee: t.assignee,
        agent: getCouncilAgent(t.assignee).displayName,
        dependsOn: t.dependsOn,
      })),
    })),
  };
}

export type Reviewer = (
  task: WorkflowTask,
  state: WorkflowTaskState,
) => 'accepted' | 'refined' | 'rejected' | Promise<'accepted' | 'refined' | 'rejected'>;

export interface WorkflowExecutorHooks {
  /** Execute one task (call your agent here). */
  execute: (task: WorkflowTask) => string | Promise<string>;
  /** Rayed's review gate after each task (defaults to accept). */
  review?: Reviewer;
  /** Progress callback per state change. */
  onStateChange?: (task: WorkflowTask, state: WorkflowTaskState) => void;
}

/**
 * Execute the workflow in dependency order. Independent tasks within a wave
 * run in parallel via Promise.all. Every completed task passes through the
 * review gate (Rayed) before dependents unblock.
 */
export async function executeWorkflow(
  workflow: CompiledWorkflow,
  hooks: WorkflowExecutorHooks,
): Promise<WorkflowRun> {
  const run: WorkflowRun = {
    workflowId: workflow.id,
    states: new Map(
      workflow.tasks.map((t) => [t.id, { taskId: t.id, state: 'pending' as TaskState }]),
    ),
    startedAt: Date.now(),
  };

  const waves = executionWaves(workflow.tasks);
  for (const wave of waves) {
    await Promise.all(
      wave.map(async (task) => {
        const state = run.states.get(task.id)!;
        state.state = 'running';
        state.startedAt = Date.now();
        hooks.onStateChange?.(task, state);

        try {
          state.result = await hooks.execute(task);
        } catch (err) {
          state.state = 'rejected';
          state.failureReason = err instanceof Error ? err.message : String(err);
          state.finishedAt = Date.now();
          hooks.onStateChange?.(task, state);
          return;
        }

        state.state = 'waiting-review';
        hooks.onStateChange?.(task, state);

        const verdict = hooks.review
          ? await hooks.review(task, state)
          : ('accepted' as const);

        if (verdict === 'rejected') {
          state.state = 'rejected';
          state.failureReason = 'Rejected in review';
        } else {
          state.state = 'accepted';
        }
        state.finishedAt = Date.now();
        hooks.onStateChange?.(task, state);
      }),
    );
  }

  run.finishedAt = Date.now();
  return run;
}
