import { describe, it, expect } from 'vitest';
import {
  COUNCIL_AGENTS,
  getCouncilAgent,
  routeToCouncil,
} from '../src/council/council.js';
import {
  compileWorkflow,
  validateWorkflow,
  detectCycle,
  executionWaves,
  lowerToPlan,
  executeWorkflow,
  WorkflowValidationError,
  type WorkflowTask,
} from '../src/workflow/compiler.js';
import { AgentMessageBus, DelegationMatrix } from '../src/workflow/bus.js';
import { ContextCompactor, type CompactionOptions } from '../src/context/compactor.js';
import { PlanGate, InMemorySessionStore } from '../src/workflow/plan-mode.js';
import type { AgentMessage } from '@lord/core';

describe('council registry (Phase 2.1)', () => {
  it('has exactly 10 members: Rayed + 9 sub-agents', () => {
    expect(COUNCIL_AGENTS).toHaveLength(10);
    expect(COUNCIL_AGENTS.map((a) => a.name)).toContain('rayed');
  });

  it('every agent has a distinct role and system prompt', () => {
    const roles = new Set(COUNCIL_AGENTS.map((a) => a.role));
    expect(roles.size).toBe(10);
    for (const agent of COUNCIL_AGENTS) {
      expect(agent.systemPrompt.length).toBeGreaterThan(100);
      expect(agent.toolGrants.length).toBeGreaterThan(0);
    }
  });

  it('resolves agents by name', () => {
    const yor = getCouncilAgent('yor');
    expect(yor.displayName).toBe('Yor');
    expect(yor.role).toContain('Security');
    expect(() => getCouncilAgent('nobody' as never)).toThrow(/Unknown council agent/);
  });

  it('routes goals to the right specialist', () => {
    expect(routeToCouncil('audit this code for security vulnerabilities')).toBe('yor');
    expect(routeToCouncil('write playwright tests for login flow')).toBe('hachi');
    expect(routeToCouncil('deploy the service to kubernetes')).toBe('leon');
    expect(routeToCouncil('run the terminal command and tail the log')).toBe('ray');
    expect(routeToCouncil('analyze this csv dataset and plot it')).toBe('morpheus');
    expect(routeToCouncil('design the new theme and css tokens')).toBe('oneirous');
    expect(routeToCouncil('add an mcp connector plugin for slack')).toBe('arima');
    expect(routeToCouncil('implement the export feature')).toBe('hans');
  });
});

describe('workflow DAG compiler (Phase 2.2)', () => {
  it('compiles a single-goal workflow with routing', () => {
    const wf = compileWorkflow('fix the memory leak in the worker pool');
    expect(wf.tasks).toHaveLength(1);
    expect(wf.tasks[0]!.assignee).toBe('hans');
    validateWorkflow(wf.tasks);
  });

  it('compiles and validates multi-task DAGs', () => {
    const wf = compileWorkflow('ship feature', [
      { title: 'Design', assignee: 'arthur' },
      { title: 'Implement', assignee: 'hans', dependsOn: ['t1'] },
      { title: 'Test', assignee: 'hachi', dependsOn: ['t2'] },
      { title: 'Deploy', assignee: 'leon', dependsOn: ['t3'] },
    ]);
    expect(() => validateWorkflow(wf.tasks)).not.toThrow();
    const waves = executionWaves(wf.tasks);
    expect(waves).toHaveLength(4);
    expect(waves[0]).toHaveLength(1);
    expect(waves[3]![0]!.assignee).toBe('leon');
  });

  it('runs independent branches in parallel waves', () => {
    const tasks: WorkflowTask[] = [
      { id: 't1', title: 'a', assignee: 'hans', dependsOn: [] },
      { id: 't2', title: 'b', assignee: 'hachi', dependsOn: ['t1'] },
      { id: 't3', title: 'c', assignee: 'yor', dependsOn: ['t1'] },
      { id: 't4', title: 'd', assignee: 'rayed', dependsOn: ['t2', 't3'] },
    ];
    const waves = executionWaves(tasks);
    expect(waves.map((w) => w.map((t) => t.id))).toEqual([['t1'], ['t2', 't3'], ['t4']]);
  });

  it('detects unknown dependencies and cycles', () => {
    expect(() =>
      validateWorkflow([{ id: 't1', title: 'x', assignee: 'hans', dependsOn: ['nope'] }]),
    ).toThrow(WorkflowValidationError);

    const cyclic: WorkflowTask[] = [
      { id: 't1', title: 'a', assignee: 'hans', dependsOn: ['t2'] },
      { id: 't2', title: 'b', assignee: 'hans', dependsOn: ['t1'] },
    ];
    expect(detectCycle(cyclic).hasCycle).toBe(true);
    expect(detectCycle(cyclic).involved).toEqual(['t1', 't2']);
    expect(() => executionWaves(cyclic)).toThrow(WorkflowValidationError);
  });

  it('lowers to a serializable plan', () => {
    const wf = compileWorkflow('goal', [
      { title: 'A', assignee: 'hans' },
      { title: 'B', assignee: 'hachi' },
      { title: 'C', assignee: 'rayed', dependsOn: ['t1', 't2'] },
    ]);
    const plan = lowerToPlan(wf);
    expect(plan.waveCount).toBe(2);
    const wave0 = (plan.waves as Array<{ tasks: Array<{ agent: string }> }>)[0]!;
    expect(wave0.tasks.map((t) => t.agent)).toEqual(['Hans', 'Hachi']);
  });

  it('executes in dependency order with review gates', async () => {
    const wf = compileWorkflow('build thing', [
      { title: 'Design', assignee: 'arthur' },
      { title: 'Implement', assignee: 'hans', dependsOn: ['t1'] },
      { title: 'Audit', assignee: 'yor', dependsOn: ['t2'] },
    ]);
    const order: string[] = [];
    const run = await executeWorkflow(wf, {
      execute: (task) => {
        order.push(task.id);
        return `done: ${task.title}`;
      },
      review: (task) => (task.id === 't3' ? 'accepted' : 'accepted'),
    });
    expect(order).toEqual(['t1', 't2', 't3']);
    expect(run.states.get('t1')!.state).toBe('accepted');
    expect(run.states.get('t2')!.result).toBe('done: Implement');
    expect(run.finishedAt).toBeGreaterThanOrEqual(run.startedAt);
    expect(run.states.get('t1')!.finishedAt).toBeGreaterThanOrEqual(run.states.get('t1')!.startedAt!);
  });

  it('rejects tasks through the Rayed review gate', async () => {
    const wf = compileWorkflow('shady', [{ title: 'x' }]);
    const run = await executeWorkflow(wf, {
      execute: () => 'suspicious output',
      review: () => 'rejected',
    });
    expect(run.states.get('t1')!.state).toBe('rejected');
  });

  it('captures execute errors as rejections without throwing', async () => {
    const wf = compileWorkflow('boom', [{ title: 'x' }]);
    const run = await executeWorkflow(wf, {
      execute: () => {
        throw new Error('agent crashed');
      },
    });
    expect(run.states.get('t1')!.state).toBe('rejected');
    expect(run.states.get('t1')!.failureReason).toBe('agent crashed');
  });
});

describe('message bus & delegation (Phase 2.3/2.4)', () => {
  it('delivers messages and mirrors everything to the coordinator', () => {
    const bus = new AgentMessageBus();
    const received: string[] = [];
    const coordLog: Array<{ from: string; kind: string }> = [];

    bus.subscribe('hans', (m) => received.push(`${m.kind}:${m.subject}`));
    bus.subscribe('coordinator', (m) => coordLog.push({ from: m.from, kind: m.kind }));

    bus.send({ kind: 'assignment', from: 'rayed', to: 'hans', subject: 'fix bug', body: 'go' });
    bus.send({ kind: 'result', from: 'hans', to: 'coordinator', subject: 'fixed', body: 'done' });

    expect(received).toEqual(['assignment:fix bug']);
    expect(coordLog.map((c) => `${c.from}:${c.kind}`)).toEqual([
      'rayed:assignment',
      'hans:result',
    ]);
  });

  it('broadcasts to all agents except the coordinator', () => {
    const bus = new AgentMessageBus();
    const hansGot: string[] = [];
    const yorGot: string[] = [];
    bus.subscribe('hans', (m) => hansGot.push(m.subject));
    bus.subscribe('yor', (m) => yorGot.push(m.subject));

    bus.send({ kind: 'broadcast', from: 'rayed', to: 'all', subject: 'context update', body: 'x' });
    expect(hansGot).toEqual(['context update']);
    expect(yorGot).toEqual(['context update']);
  });

  it('tracks pending questions', () => {
    const bus = new AgentMessageBus();
    const q = bus.send({ kind: 'question', from: 'hachi', to: 'coordinator', subject: 'which db?', body: '?' });
    expect(bus.pendingQuestions()).toHaveLength(1);
    bus.send({ kind: 'result', from: 'rayed', to: 'hachi', subject: 'postgres', body: 'postgres 16', inReplyTo: q.id });
    expect(bus.pendingQuestions()).toHaveLength(0);
  });

  it('delegation matrix dispatches → delivers → refines', async () => {
    const bus = new AgentMessageBus();
    const matrix = new DelegationMatrix(bus);
    const states: string[] = [];
    matrix.onDelegation((d) => states.push(d.state));

    const d = await matrix.dispatch({ to: 'hans', instruction: 'refactor the auth module', context: ['src/auth.ts'] });
    expect(d.state).toBe('dispatched');
    expect(states).toEqual(['dispatched']);

    matrix.markInProgress(d.id);
    matrix.markDelivered(d.id, 'auth module refactored, 3 files changed');
    expect(matrix.get(d.id)!.state).toBe('delivered');

    const results = bus.history({ kind: 'result' });
    expect(results).toHaveLength(1);
    expect(results[0]!.body).toContain('3 files changed');

    matrix.refine(d.id, 'also update the tests');
    expect(matrix.get(d.id)!.state).toBe('refining');

    expect(matrix.list({ to: 'hans' })).toHaveLength(1);
    expect(matrix.list({ to: 'yor' })).toHaveLength(0);
  });
});

describe('context compactor (Phase 2.5)', () => {
  function makeMessages(n: number): AgentMessage[] {
    return Array.from({ length: n }, (_, i) => ({
      id: `m${i}`,
      role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content:
        i % 4 === 0
          ? `Decision: we will use the event-sourcing pattern for module ${i}.`
          : i % 4 === 1
            ? `Should we also add pagination to the API? Tbd.`
            : `Working on file src/agent-${i}.ts, refactoring the handler.`,
      timestamp: 1_000 + i,
    }));
  }

  it('compacts long sessions keeping the tail verbatim', async () => {
    const compactor = new ContextCompactor({ tailCount: 6, triggerThreshold: 20 });
    const messages = makeMessages(40);
    expect(compactor.shouldCompact(messages)).toBe(true);

    const summary = await compactor.compact(messages);
    expect(summary.compactedCount).toBe(34);
    expect(summary.keptMessages).toHaveLength(7); // digest + 6 tail
    expect(summary.keptMessages[0]!.role).toBe('system');
    expect(summary.keptMessages[0]!.content).toContain('Compacted context digest');
  });

  it('extracts decisions, questions, and touched paths', async () => {
    const compactor = new ContextCompactor({ tailCount: 2 });
    const summary = await compactor.compact(makeMessages(24));
    expect(summary.decisions.length).toBeGreaterThan(0);
    expect(summary.decisions[0]).toMatch(/event-sourcing/i);
    expect(summary.openQuestions.length).toBeGreaterThan(0);
    expect(summary.touchedPaths.some((p) => p.startsWith('src/agent-'))).toBe(true);
  });

  it('supports custom LLM summarizer', async () => {
    const options: CompactionOptions = {
      tailCount: 2,
      customSummarizer: async (msgs) => ({
        digest: `LLM digest of ${msgs.length} messages`,
        decisions: ['use postgres'],
        openQuestions: [],
      }),
    };
    const compactor = new ContextCompactor(options);
    const summary = await compactor.compact(makeMessages(10));
    expect(summary.digest).toContain('LLM digest of 8');
    expect(summary.decisions).toEqual(['use postgres']);
  });

  it('compactIfNeeded is a no-op below the threshold', async () => {
    const compactor = new ContextCompactor({ triggerThreshold: 100 });
    const messages = makeMessages(5);
    const result = await compactor.compactIfNeeded(messages);
    expect(result.compacted).toBe(false);
    expect(result.messages).toBe(messages);
  });

  it('truncates oversized digests', async () => {
    const compactor = new ContextCompactor({ tailCount: 2, maxDigestChars: 200 });
    const summary = await compactor.compact(makeMessages(30));
    expect(summary.digest.length).toBeLessThanOrEqual(220);
  });
});

describe('plan mode & sessions (Phase 2.9/2.10)', () => {
  it('drafts a default decomposition with the right assignees', () => {
    const gate = new PlanGate();
    const plan = gate.draft({ goal: 'add oauth login' });
    expect(plan.status).toBe('awaiting-approval');
    expect(plan.steps.map((s) => s.assignee)).toEqual(['arthur', 'hans', 'yor', 'hachi', 'rayed']);
  });

  it('approval compiles an executable workflow', () => {
    const gate = new PlanGate();
    const plan = gate.draft({
      goal: 'ship it',
      steps: [
        { title: 'Design', assignee: 'arthur' },
        { title: 'Build', assignee: 'hans', dependsOn: ['t1'] },
      ],
    });
    const approved = gate.approve(plan.id, 'looks good');
    expect(approved.status).toBe('approved');
    expect(approved.workflow).toBeDefined();
    expect(approved.workflow!.tasks).toHaveLength(2);

    const exported = gate.exportPlan(plan.id);
    expect((exported.dag as { waveCount: number }).waveCount).toBe(2);
  });

  it('enforces the approval gate', () => {
    const gate = new PlanGate();
    const plan = gate.draft({ goal: 'x' });
    expect(() => gate.markExecuting(plan.id)).toThrow(/not approved/);
    gate.approve(plan.id);
    gate.markExecuting(plan.id);
    gate.markCompleted(plan.id);
    expect(gate.get(plan.id)!.status).toBe('completed');
  });

  it('reject archives with a note', () => {
    const gate = new PlanGate();
    const plan = gate.draft({ goal: 'y' });
    gate.reject(plan.id, 'too risky for this sprint');
    expect(gate.get(plan.id)!.status).toBe('rejected');
    expect(gate.get(plan.id)!.reviewerNote).toBe('too risky for this sprint');
  });

  it('persists and resumes sessions', async () => {
    const store = new InMemorySessionStore();
    await store.save({
      id: 's1',
      agentType: 'code',
      provider: 'lord-free',
      model: 'lord-v1',
      messages: [{ id: 'm1', role: 'user', content: 'hello', timestamp: 1 }],
      planIds: ['plan-1'],
      savedAt: Date.now(),
    });
    const loaded = await store.load('s1');
    expect(loaded?.messages).toHaveLength(1);
    expect((await store.list()).map((s) => s.id)).toEqual(['s1']);
    await store.delete('s1');
    expect(await store.load('s1')).toBeNull();
  });
});
