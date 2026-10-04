// LORD IDE — Subagent Delegation & Message Bus (Phase 2.3, 2.4)
// Rayed spawns child agents, guides them, monitors progress, and coordinates
// handoffs. Agents exchange typed messages through a supervised bus: every
// message is visible to the coordinator (Rayed) at all times.

import type { CouncilAgentName } from '../council/council.js';
import { generateId } from '@lord/core';

export type MessageKind =
  | 'assignment' // Rayed → agent: do this task
  | 'guidance' // Rayed → agent: correction/steering
  | 'result' // agent → Rayed: task output
  | 'question' // agent → Rayed or peer: blocking question
  | 'handoff' // agent → agent: deliver work product
  | 'broadcast'; // Rayed → all: context update

export interface AgentMessage {
  id: string;
  kind: MessageKind;
  from: CouncilAgentName | 'user';
  to: CouncilAgentName | 'coordinator' | 'all';
  workflowId?: string;
  taskId?: string;
  subject: string;
  body: string;
  timestamp: number;
  /** id of the message this answers. */
  inReplyTo?: string;
}

export type BusSubscriber = (message: AgentMessage) => void;

export class AgentMessageBus {
  private readonly subscribers = new Map<CouncilAgentName | 'coordinator', Set<BusSubscriber>>();
  private readonly log: AgentMessage[] = [];
  private readonly maxLog = 1_000;

  /**
   * Send a message. The coordinator receives a mirrored copy of every
   * message (supervision), and the recipient gets the original.
   */
  public send(message: Omit<AgentMessage, 'id' | 'timestamp'>): AgentMessage {
    const full: AgentMessage = { ...message, id: generateId(), timestamp: Date.now() };

    this.log.push(full);
    if (this.log.length > this.maxLog) this.log.shift();

    // Deliver to the named recipient
    if (full.to === 'all') {
      for (const [key, subs] of this.subscribers) {
        if (key !== 'coordinator') this.deliver(subs, full);
      }
    } else {
      const subs = this.subscribers.get(full.to);
      if (subs) this.deliver(subs, full);
    }

    // Coordinator supervision mirror (skip when coordinator is the recipient)
    if (full.to !== 'coordinator') {
      const coord = this.subscribers.get('coordinator');
      if (coord) this.deliver(coord, full);
    }

    return full;
  }

  public subscribe(
    who: CouncilAgentName | 'coordinator',
    handler: BusSubscriber,
  ): () => void {
    if (!this.subscribers.has(who)) this.subscribers.set(who, new Set());
    this.subscribers.get(who)!.add(handler);
    return () => this.subscribers.get(who)?.delete(handler);
  }

  /** Full message log (for the workflow timeline UI). */
  public history(filter?: { workflowId?: string; kind?: MessageKind }): AgentMessage[] {
    return this.log.filter(
      (m) =>
        (filter?.workflowId === undefined || m.workflowId === filter.workflowId) &&
        (filter?.kind === undefined || m.kind === filter.kind),
    );
  }

  /** Unanswered questions addressed to the coordinator. */
  public pendingQuestions(): AgentMessage[] {
    const answered = new Set(this.log.map((m) => m.inReplyTo).filter(Boolean));
    return this.log.filter((m) => m.kind === 'question' && !answered.has(m.id));
  }

  public clear(): void {
    this.log.length = 0;
  }

  private deliver(subs: Set<BusSubscriber>, message: AgentMessage): void {
    for (const sub of subs) {
      try {
        sub(message);
      } catch {
        /* subscriber errors never break the bus */
      }
    }
  }
}

// ─── Delegation matrix (Phase 2.3) ────────────────────────────────────────────

export interface Delegation {
  id: string;
  workflowId?: string;
  taskId?: string;
  /** Rayed always delegates; field kept for future peer-delegation. */
  from: CouncilAgentName;
  to: CouncilAgentName;
  instruction: string;
  context: string[];
  state: 'dispatched' | 'in-progress' | 'delivered' | 'refining' | 'cancelled';
  createdAt: number;
  updatedAt: number;
}

export type DelegationHandler = (delegation: Delegation) => void | Promise<void>;

/**
 * The delegation matrix tracks every Rayed → sub-agent spawn: dispatch,
 * progress, guidance loops, and final delivery.
 */
export class DelegationMatrix {
  private readonly delegations = new Map<string, Delegation>();
  private readonly handlers = new Set<DelegationHandler>();

  constructor(private readonly bus: AgentMessageBus) {}

  public onDelegation(handler: DelegationHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  /** Rayed dispatches work to a sub-agent. */
  public async dispatch(input: {
    to: CouncilAgentName;
    instruction: string;
    context?: string[];
    workflowId?: string;
    taskId?: string;
  }): Promise<Delegation> {
    const now = Date.now();
    const delegation: Delegation = {
      id: generateId(),
      from: 'rayed',
      to: input.to,
      instruction: input.instruction,
      context: input.context ?? [],
      state: 'dispatched',
      ...(input.workflowId !== undefined ? { workflowId: input.workflowId } : {}),
      ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.delegations.set(delegation.id, delegation);

    this.bus.send({
      kind: 'assignment',
      from: 'rayed',
      to: input.to,
      ...(input.workflowId !== undefined ? { workflowId: input.workflowId } : {}),
      ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
      subject: `Task assignment: ${input.instruction.slice(0, 60)}`,
      body: input.instruction,
    });

    for (const h of this.handlers) await h(delegation);
    return delegation;
  }

  public markInProgress(id: string): void {
    this.update(id, { state: 'in-progress' });
  }

  public markDelivered(id: string, result: string): void {
    const d = this.delegations.get(id);
    if (!d) return;
    this.update(id, { state: 'delivered' });
    this.bus.send({
      kind: 'result',
      from: d.to,
      to: 'coordinator',
      ...(d.workflowId !== undefined ? { workflowId: d.workflowId } : {}),
      ...(d.taskId !== undefined ? { taskId: d.taskId } : {}),
      subject: `Delivered: ${d.instruction.slice(0, 60)}`,
      body: result,
    });
  }

  /** Rayed refines — sends guidance and reopens the delegation. */
  public refine(id: string, guidance: string): void {
    const d = this.delegations.get(id);
    if (!d) return;
    this.update(id, { state: 'refining' });
    this.bus.send({
      kind: 'guidance',
      from: 'rayed',
      to: d.to,
      ...(d.workflowId !== undefined ? { workflowId: d.workflowId } : {}),
      ...(d.taskId !== undefined ? { taskId: d.taskId } : {}),
      subject: 'Refinement guidance',
      body: guidance,
    });
  }

  public cancel(id: string): void {
    this.update(id, { state: 'cancelled' });
  }

  public get(id: string): Delegation | undefined {
    return this.delegations.get(id);
  }

  public list(filter?: { to?: CouncilAgentName; state?: Delegation['state'] }): Delegation[] {
    return [...this.delegations.values()].filter(
      (d) =>
        (filter?.to === undefined || d.to === filter.to) &&
        (filter?.state === undefined || d.state === filter.state),
    );
  }

  private update(id: string, patch: Partial<Delegation>): void {
    const d = this.delegations.get(id);
    if (!d) return;
    Object.assign(d, patch, { updatedAt: Date.now() });
  }
}
