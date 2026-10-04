// LORD IDE — Plan Mode & Session Persistence (Phase 2.9, 2.10)
// Plan mode: Rayed drafts an execution plan, the user reviews/approves, and
// only then are sub-agents dispatched in parallel. Session persistence
// stores conversations so they resume across IDE restarts.

import { compileWorkflow, lowerToPlan, type CompiledWorkflow, type WorkflowTaskInput } from './compiler.js';
import type { CouncilAgentName } from '../council/council.js';

export type PlanStatus = 'drafting' | 'awaiting-approval' | 'approved' | 'rejected' | 'executing' | 'completed' | 'cancelled';

export interface PlanStep {
  title: string;
  description?: string;
  assignee?: CouncilAgentName;
  dependsOn?: string[];
}

export interface ExecutionPlan {
  id: string;
  goal: string;
  status: PlanStatus;
  steps: PlanStep[];
  workflow?: CompiledWorkflow;
  createdAt: number;
  reviewedAt?: number;
  reviewerNote?: string;
}

export interface PlanDraftRequest {
  goal: string;
  steps?: PlanStep[];
  /** Auto-derive steps from a goal when not provided (heuristic decomposition). */
  autoDecompose?: boolean;
}

let planCounter = 0;

/**
 * Draft an execution plan for a goal. With `autoDecompose`, splits the goal
 * into standard engineering phases assigned by the routing rules.
 */
export function draftPlan(request: PlanDraftRequest): ExecutionPlan {
  const plan: ExecutionPlan = {
    id: `plan-${Date.now().toString(36)}-${++planCounter}`,
    goal: request.goal,
    status: 'awaiting-approval',
    steps: [],
    createdAt: Date.now(),
  };

  if (request.steps && request.steps.length > 0) {
    plan.steps = request.steps;
  } else if (request.autoDecompose !== false) {
    plan.steps = defaultDecomposition(request.goal);
  } else {
    plan.steps = [{ title: request.goal }];
  }

  return plan;
}

/** Standard Rayed decomposition: architect → implement → verify → ship. */
function defaultDecomposition(goal: string): PlanStep[] {
  return [
    {
      title: `Design approach for: ${goal}`,
      description: 'Define the technical approach, module boundaries and contracts.',
      assignee: 'arthur',
      dependsOn: [],
    },
    {
      title: `Implement: ${goal}`,
      description: 'Write the code per the approved approach.',
      assignee: 'hans',
      dependsOn: ['t1'],
    },
    {
      title: `Security & performance review: ${goal}`,
      description: 'Zero-trust audit of the new code.',
      assignee: 'yor',
      dependsOn: ['t2'],
    },
    {
      title: `Test coverage: ${goal}`,
      description: 'Unit + integration tests for the change.',
      assignee: 'hachi',
      dependsOn: ['t2'],
    },
    {
      title: `Final review & synthesis: ${goal}`,
      description: 'Rayed validates all results and synthesizes the answer.',
      assignee: 'rayed',
      dependsOn: ['t3', 't4'],
    },
  ];
}

export class PlanGate {
  private plans = new Map<string, ExecutionPlan>();

  public draft(request: PlanDraftRequest): ExecutionPlan {
    const plan = draftPlan(request);
    this.plans.set(plan.id, plan);
    return plan;
  }

  public get(id: string): ExecutionPlan | undefined {
    return this.plans.get(id);
  }

  public list(): ExecutionPlan[] {
    return [...this.plans.values()].sort((a, b) => b.createdAt - a.createdAt);
  }

  /** User approves → compile into an executable workflow DAG. */
  public approve(planId: string, note?: string): ExecutionPlan {
    const plan = this.mustGet(planId);
    if (plan.status !== 'awaiting-approval') {
      throw new Error(`Plan ${planId} is '${plan.status}', not awaiting approval`);
    }
    const tasks: WorkflowTaskInput[] = plan.steps.map((s) => ({
      title: s.title,
      ...(s.description !== undefined ? { description: s.description } : {}),
      ...(s.assignee !== undefined ? { assignee: s.assignee } : {}),
      ...(s.dependsOn !== undefined ? { dependsOn: s.dependsOn } : {}),
    }));
    plan.workflow = compileWorkflow(plan.goal, tasks);
    plan.status = 'approved';
    plan.reviewedAt = Date.now();
    if (note) plan.reviewerNote = note;
    return plan;
  }

  /** User rejects → plan archived with the note. */
  public reject(planId: string, note?: string): ExecutionPlan {
    const plan = this.mustGet(planId);
    if (plan.status !== 'awaiting-approval') {
      throw new Error(`Plan ${planId} is '${plan.status}', not awaiting approval`);
    }
    plan.status = 'rejected';
    plan.reviewedAt = Date.now();
    if (note) plan.reviewerNote = note;
    return plan;
  }

  public markExecuting(planId: string): void {
    const plan = this.mustGet(planId);
    if (plan.status !== 'approved') throw new Error(`Plan ${planId} is not approved`);
    plan.status = 'executing';
  }

  public markCompleted(planId: string): void {
    const plan = this.mustGet(planId);
    if (plan.status !== 'executing') throw new Error(`Plan ${planId} is not executing`);
    plan.status = 'completed';
  }

  public cancel(planId: string): void {
    const plan = this.mustGet(planId);
    if (plan.status === 'completed') throw new Error('Cannot cancel a completed plan');
    plan.status = 'cancelled';
  }

  /** Serializable plan + lowered DAG for UI/audit. */
  public exportPlan(planId: string): Record<string, unknown> {
    const plan = this.mustGet(planId);
    return {
      plan,
      dag: plan.workflow ? lowerToPlan(plan.workflow) : null,
    };
  }

  private mustGet(id: string): ExecutionPlan {
    const plan = this.plans.get(id);
    if (!plan) throw new Error(`Unknown plan: ${id}`);
    return plan;
  }
}

// ─── Session persistence (Phase 2.10) ─────────────────────────────────────────

export interface PersistedSession {
  id: string;
  workspaceRoot?: string;
  agentType: string;
  provider: string;
  model: string;
  messages: unknown[];
  planIds: string[];
  savedAt: number;
}

export interface SessionStore {
  save(session: PersistedSession): Promise<void>;
  load(sessionId: string): Promise<PersistedSession | null>;
  list(workspaceRoot?: string): Promise<PersistedSession[]>;
  delete(sessionId: string): Promise<void>;
}

/** In-memory session store (default). Swap for a file/IndexedDB store. */
export class InMemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, PersistedSession>();

  public async save(session: PersistedSession): Promise<void> {
    this.sessions.set(session.id, { ...session, savedAt: Date.now() });
  }

  public async load(sessionId: string): Promise<PersistedSession | null> {
    return this.sessions.get(sessionId) ?? null;
  }

  public async list(workspaceRoot?: string): Promise<PersistedSession[]> {
    return [...this.sessions.values()]
      .filter((s) => workspaceRoot === undefined || s.workspaceRoot === workspaceRoot)
      .sort((a, b) => b.savedAt - a.savedAt);
  }

  public async delete(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }
}
