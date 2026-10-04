// LORD IDE — Context Compaction Engine (Phase 2.5)
// Summarizes long agent sessions so the context window stays clean and
// coherent after 100+ turns. Preserves architectural decisions, open
// questions, tool results summary, and recent verbatim messages; older
// turns are compressed into a structured digest.

import type { AgentMessage } from '@lord/core';

export interface CompactionSummary {
  /** Number of messages that were compacted away. */
  compactedCount: number;
  /** Messages kept verbatim (recent tail). */
  keptMessages: AgentMessage[];
  /** Structured digest injected as a system message. */
  digest: string;
  /** Key architectural decisions extracted from the conversation. */
  decisions: string[];
  /** Open questions / unresolved threads. */
  openQuestions: string[];
  /** Files and tools touched during compacted turns. */
  touchedPaths: string[];
  compactedAt: number;
}

export interface CompactionOptions {
  /** Keep this many recent messages verbatim (default 12). */
  tailCount?: number;
  /** Compact when message count exceeds this (default 80). */
  triggerThreshold?: number;
  /** Hard cap on digest length in characters (default 4000). */
  maxDigestChars?: number;
  /** Optional custom summarizer (LLM). Receives compacted messages. */
  customSummarizer?: (messages: AgentMessage[]) => Promise<{ digest: string; decisions: string[]; openQuestions: string[] }>;
}

const DECISION_PATTERNS = [
  /\b(decided|decision|agreed|chosen|we will|we'll use|going with|settled on)\b/i,
  /\b(architecture|pattern|convention|contract|schema|api shape)\b/i,
];

const QUESTION_PATTERNS = [
  /\b(should we|do we|shall we|open question|tbd|unresolved|needs? decision|pending)\b/i,
  /\?\s*$/m,
];

const PATH_PATTERN = /(?:[\w./-]+\/)*[\w.-]+\.(?:ts|tsx|js|jsx|py|rs|go|java|md|json|ya?ml|toml|css|html|sql)/g;

/** Default heuristic summarizer — extractive, zero-dependency, offline. */
function heuristicSummarize(messages: AgentMessage[]): { digest: string; decisions: string[]; openQuestions: string[] } {
  const decisions = new Set<string>();
  const openQuestions = new Set<string>();
  const digestLines: string[] = [];

  for (const msg of messages) {
    const isUser = msg.role === 'user';
    const content = msg.content;
    const sentences = content
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 12 && s.length < 300);

    for (const s of sentences) {
      if (DECISION_PATTERNS.some((re) => re.test(s))) {
        decisions.add(s.replace(/\s+/g, ' ').trim());
      }
      if (QUESTION_PATTERNS.some((re) => re.test(s))) {
        openQuestions.add(s.replace(/\s+/g, ' ').trim());
      }
    }

    if (isUser && digestLines.length < 30) {
      digestLines.push(`- User: ${content.slice(0, 140).replace(/\n/g, ' ')}`);
    } else if (msg.role === 'assistant' && digestLines.length < 60) {
      digestLines.push(`- Agent: ${content.slice(0, 140).replace(/\n/g, ' ')}`);
    }
  }

  const digest = [
    '## Compacted context digest',
    ...digestLines,
    decisions.size > 0 ? '\n### Architectural decisions' : '',
    ...[...decisions].slice(0, 10).map((d) => `- ${d}`),
    openQuestions.size > 0 ? '\n### Open questions' : '',
    ...[...openQuestions].slice(0, 8).map((q) => `- ${q}`),
  ]
    .filter(Boolean)
    .join('\n');

  return { digest, decisions: [...decisions].slice(0, 10), openQuestions: [...openQuestions].slice(0, 8) };
}

export class ContextCompactor {
  constructor(private options: CompactionOptions = {}) {}

  /** True when a session should be compacted now. */
  public shouldCompact(messages: AgentMessage[]): boolean {
    return messages.length > (this.options.triggerThreshold ?? 80);
  }

  /**
   * Compact a session: summarize all but the most recent `tailCount`
   * messages into a digest. Returns the new message list — digest first,
   * then the verbatim tail.
   */
  public async compact(messages: AgentMessage[]): Promise<CompactionSummary> {
    const tailCount = this.options.tailCount ?? 12;
    if (messages.length <= tailCount) {
      return {
        compactedCount: 0,
        keptMessages: messages,
        digest: '',
        decisions: [],
        openQuestions: [],
        touchedPaths: [],
        compactedAt: Date.now(),
      };
    }

    const splitAt = messages.length - tailCount;
    const toCompact = messages.slice(0, splitAt);
    const kept = messages.slice(splitAt);

    let result: { digest: string; decisions: string[]; openQuestions: string[] };
    if (this.options.customSummarizer) {
      result = await this.options.customSummarizer(toCompact);
    } else {
      result = heuristicSummarize(toCompact);
    }

    const maxChars = this.options.maxDigestChars ?? 4_000;
    const digest =
      result.digest.length > maxChars ? result.digest.slice(0, maxChars) + '\n… (truncated)' : result.digest;

    const touched = new Set<string>();
    for (const msg of toCompact) {
      for (const m of msg.content.match(PATH_PATTERN) ?? []) touched.add(m);
    }

    return {
      compactedCount: toCompact.length,
      keptMessages: [
        {
          id: 'compaction-digest',
          role: 'system',
          content: digest,
          timestamp: Date.now(),
        },
        ...kept,
      ],
      digest,
      decisions: result.decisions,
      openQuestions: result.openQuestions,
      touchedPaths: [...touched].slice(0, 50),
      compactedAt: Date.now(),
    };
  }

  /**
   * Convenience: compact-if-needed, returning the message list to store.
   */
  public async compactIfNeeded(messages: AgentMessage[]): Promise<{ messages: AgentMessage[]; compacted: boolean }> {
    if (!this.shouldCompact(messages)) return { messages, compacted: false };
    const summary = await this.compact(messages);
    return { messages: summary.keptMessages, compacted: true };
  }
}
