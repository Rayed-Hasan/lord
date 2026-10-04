// LORD IDE — Self-Healing Selectors (Phase 5.3)
// When a recorded selector breaks after UI changes, score candidate elements
// by multi-signal similarity (attributes, text, position, tag role) and heal
// to the best match. Inspired by Playwright codegen + ZCode browser-use.

export interface ElementCandidate {
  tag: string;
  id?: string;
  classes?: string[];
  text?: string;
  attributes?: Record<string, string>;
  /** Position in the last-known-good snapshot (0-based). */
  domIndex?: number;
  /** Accessibility role when known. */
  role?: string;
  name?: string;
  testId?: string;
}

export type SelectorStrategy =
  | 'test-id'
  | 'id'
  | 'role-name'
  | 'text'
  | 'css'
  | 'xpath';

export interface SelectorSpec {
  strategy: SelectorStrategy;
  value: string;
}

export interface HealResult {
  healed: boolean;
  selector: SelectorSpec;
  /** Confidence 0..1 of the healed match. */
  score: number;
  reason: string;
}

/** Parse a Playwright-style selector string into a typed spec. */
export function parseSelector(raw: string): SelectorSpec {
  const trimmed = raw.trim();
  if (trimmed.startsWith('[data-testid=') || trimmed.startsWith('data-testid=') || trimmed.startsWith('testId=')) {
    const value = trimmed.replace(/^\[?data-testid=|^testId=/, '').replace(/\]$/, '').replace(/^"|"$/g, '');
    return { strategy: 'test-id', value };
  }
  if (trimmed.startsWith('#') && !trimmed.includes(' ')) {
    return { strategy: 'id', value: trimmed.slice(1) };
  }
  if (trimmed.startsWith('role=')) {
    const body = trimmed.slice(5);
    const m = /^([\w-]+)\[name=\s*"?([^"\]]*)"?\]$/.exec(body);
    if (m) return { strategy: 'role-name', value: `${m[1]} [name=${m[2]}]` };
    return { strategy: 'role-name', value: body.replace(/\[.*\]$/, '') || body };
  }
  if (trimmed.startsWith('text=')) {
    return { strategy: 'text', value: trimmed.slice(5) };
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('xpath=')) {
    return { strategy: 'xpath', value: trimmed.replace(/^xpath=/, '') };
  }
  return { strategy: 'css', value: trimmed };
}

/** Render a spec back to a Playwright selector string. */
export function selectorToString(spec: SelectorSpec): string {
  switch (spec.strategy) {
    case 'test-id':
      return `[data-testid="${spec.value}"]`;
    case 'id':
      return `#${spec.value}`;
    case 'role-name': {
      const m = /^(\S+)\s+\[name=(.+)\]$/.exec(spec.value);
      return m ? `role=${m[1]}[name=${m[2]}]` : `role=${spec.value}`;
    }
    case 'text':
      return `text=${spec.value}`;
    case 'xpath':
      return `xpath=${spec.value}`;
    default:
      return spec.value;
  }
}

/**
 * Heal a broken selector against the current DOM candidates.
 * Returns the original selector when a confident match (>0.6) is found;
 * `healed: false` means no candidate passed the threshold.
 */
export function healSelector(
  broken: string,
  candidates: ElementCandidate[],
  options: { minScore?: number; expectedText?: string } = {},
): HealResult {
  const spec = parseSelector(broken);
  const minScore = options.minScore ?? 0.6;

  let best: { candidate: ElementCandidate; score: number; reason: string } | null = null;

  for (const candidate of candidates) {
    const score = scoreCandidate(spec, candidate, options.expectedText);
    if (score > 0 && (!best || score > best.score)) {
      best = { candidate, score, reason: reasonFor(spec, candidate, score) };
    }
  }

  if (!best || best.score < minScore) {
    return {
      healed: false,
      selector: spec,
      score: best?.score ?? 0,
      reason: best ? `Best candidate scored ${best.score.toFixed(2)} (< ${minScore})` : 'No candidates in DOM',
    };
  }

  // Preserve the original selector strategy when the best candidate can
  // express it (e.g. role=button[name=…] heals to the same strategy with the
  // updated name) — otherwise fall back to the most stable strategy.
  const healedSpec = preserveStrategy(spec.strategy, best.candidate) ?? toSelectorSpec(best.candidate);
  return {
    healed: healedSpec.value !== spec.value || healedSpec.strategy !== spec.strategy,
    selector: healedSpec,
    score: best.score,
    reason: best.reason,
  };
}

/** Prefer the original strategy family if the candidate supports it. */
function preserveStrategy(strategy: SelectorStrategy, candidate: ElementCandidate): SelectorSpec | null {
  switch (strategy) {
    case 'role-name':
      if (candidate.role && candidate.name) {
        return { strategy: 'role-name', value: `${candidate.role} [name=${candidate.name}]` };
      }
      return null;
    case 'text':
      if (candidate.text) return { strategy: 'text', value: candidate.text };
      return null;
    case 'css': {
      if (candidate.classes && candidate.classes.length > 0) {
        return { strategy: 'css', value: `${candidate.tag}.${candidate.classes[0]}` };
      }
      return null;
    }
    default:
      return null; // test-id/id already map 1:1 via toSelectorSpec
  }
}

/** Convert a DOM candidate into the most stable selector spec. */
export function toSelectorSpec(candidate: ElementCandidate): SelectorSpec {
  if (candidate.testId) return { strategy: 'test-id', value: candidate.testId };
  if (candidate.id) return { strategy: 'id', value: candidate.id };
  if (candidate.role && candidate.name) {
    return { strategy: 'role-name', value: `${candidate.role} [name=${candidate.name}]` };
  }
  if (candidate.classes && candidate.classes.length > 0) {
    return { strategy: 'css', value: `${candidate.tag}.${candidate.classes[0]}` };
  }
  return { strategy: 'text', value: candidate.text ?? candidate.tag };
}

function scoreCandidate(spec: SelectorSpec, candidate: ElementCandidate, expectedText?: string): number {
  let score = 0;

  switch (spec.strategy) {
    case 'test-id':
      if (candidate.testId === spec.value) return 1;
      if (candidate.testId && similarity(spec.value, candidate.testId) > 0.6) {
        score = 0.4 + similarity(spec.value, candidate.testId) * 0.5;
      }
      break;
    case 'id':
      if (candidate.id === spec.value) return 1;
      if (candidate.id) {
        score = 0.35 + similarity(spec.value, candidate.id) * 0.5;
      }
      break;
    case 'role-name': {
      const [role, name] = spec.value.split(/\s+\[name=/).map((s) => s.replace(/\]$/, ''));
      if (candidate.role === role) score = 0.45;
      if (name && candidate.name && similarity(name, candidate.name) > 0.5) {
        score += similarity(name, candidate.name) * 0.45;
      }
      break;
    }
    case 'text':
      if (candidate.text === spec.value) return 1;
      if (candidate.text) score = 0.3 + similarity(spec.value, candidate.text) * 0.6;
      break;
    case 'css': {
      // Match on tag + class overlap
      const tagMatch = /^([a-z][\w-]*)/i.exec(spec.value)?.[1]?.toLowerCase();
      const classes = [...spec.value.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!);
      if (tagMatch && candidate.tag.toLowerCase() === tagMatch) score += 0.3;
      if (classes.length > 0 && candidate.classes) {
        const overlap = classes.filter((c) => candidate.classes!.includes(c)).length;
        score += (overlap / classes.length) * 0.5;
      }
      break;
    }
    case 'xpath':
      // Loose: compare the final node test/text hint
      if (candidate.text && spec.value.includes(candidate.text)) return 0.75;
      score = 0.2;
      break;
  }

  // Global signals: expected text and attribute overlap
  if (expectedText && candidate.text && similarity(expectedText, candidate.text) > 0.7) {
    score += 0.2;
  }
  if (spec.strategy === 'css' || spec.strategy === 'xpath') {
    const attrs = candidate.attributes ?? {};
    for (const v of Object.values(attrs)) {
      if (spec.value.includes(v) && v.length > 2) score += 0.1;
    }
  }

  return Math.min(1, score);
}

function reasonFor(spec: SelectorSpec, candidate: ElementCandidate, score: number): string {
  const target = candidate.testId
    ? `testId=${candidate.testId}`
    : candidate.id
      ? `#${candidate.id}`
      : `${candidate.tag}${candidate.classes?.length ? `.${candidate.classes[0]}` : ''}`;
  const parts: string[] = [];
  if (candidate.tag) parts.push(`tag <${candidate.tag}>`);
  if (candidate.text) parts.push(`text "${candidate.text.slice(0, 30)}"`);
  if (candidate.attributes) {
    for (const [k, v] of Object.entries(candidate.attributes)) {
      if (spec.value.includes(v)) parts.push(`attribute ${k}=${v}`);
    }
  }
  return `Healed ${spec.strategy} → ${target} (score ${score.toFixed(2)}) via ${parts.join(', ') || 'position'}`;
}

/** Character-bigram similarity (shared implementation for DOM text). */
function similarity(a: string, b: string): number {
  const ta = a.trim().toLowerCase();
  const tb = b.trim().toLowerCase();
  if (ta === tb) return 1;
  if (ta.length < 2 || tb.length < 2) return ta === tb ? 1 : 0;
  const grams = new Map<string, number>();
  for (let i = 0; i < ta.length - 1; i++) {
    const g = ta.slice(i, i + 2);
    grams.set(g, (grams.get(g) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < tb.length - 1; i++) {
    const g = tb.slice(i, i + 2);
    const c = grams.get(g) ?? 0;
    if (c > 0) {
      grams.set(g, c - 1);
      overlap++;
    }
  }
  return (2 * overlap) / (ta.length - 1 + tb.length - 1);
}

/** Rewrite a recorded spec file with healed selectors. */
export function healSpecSource(
  source: string,
  heals: Array<{ broken: string; healed: string }>,
): string {
  let out = source;
  for (const { broken, healed } of heals) {
    out = out.split(broken).join(healed);
  }
  return out;
}
