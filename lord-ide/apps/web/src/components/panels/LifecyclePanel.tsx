'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Play,
  Plus,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  FileJson,
  GitCommitHorizontal,
} from 'lucide-react';

interface RunSummary {
  id: string;
  title: string;
  goal: string;
  status: string;
  actor: string;
  createdAt: number;
  updatedAt: number;
  checkCount: number;
  failedChecks: number;
  pendingApprovals: number;
  actionCount: number;
  proofCount: number;
}

interface ToolInfo {
  id: string;
  title: string;
  risk: 'read' | 'local-write' | 'remote-mutate';
  description: string;
}

interface LifecycleRun {
  id: string;
  title: string;
  goal: string;
  status: string;
  actor: string;
  change: {
    summary?: string;
    workspace: { branch?: string; head?: string; dirty: boolean };
    diffs: Array<{ path: string; status: string }>;
    diagnostics: unknown[];
    proposedEdits: unknown[];
    notes: string[];
  };
  checks: Array<{
    id: string;
    name: string;
    kind: string;
    toolId: string;
    status: string;
    resultStatus: string;
    outputSummary?: string;
    error?: string;
    durationMs?: number;
    artifactIds: string[];
  }>;
  approvals: Array<{
    id: string;
    decision: string;
    fingerprint: string;
    requestedBy: string;
    approver?: string;
    note?: string;
    mutation: {
      environment: string;
      toolId: string;
      action: string;
      summary: string;
      input: Record<string, unknown>;
      blastRadius?: string;
      rollback?: string;
    };
  }>;
  actions: Array<{
    id: string;
    toolId: string;
    status: string;
    actor: string;
    approvalId?: string;
    outputSummary?: string;
    error?: string;
    rollback?: string;
  }>;
  proof: Array<{
    id: string;
    kind: string;
    environment: string;
    target?: string;
    status: string;
    summary: string;
    artifactIds: string[];
  }>;
  artifacts: Array<{ id: string; name: string; kind: string; path: string; sizeBytes: number }>;
  completion?: { completedAt: number; summary: string };
}

const STATUS_STYLE: Record<string, string> = {
  draft: 'text-foreground-subtle',
  active: 'text-info',
  'checks-failed': 'text-warning',
  'awaiting-approval': 'text-warning',
  failed: 'text-danger',
  completed: 'text-success',
  cancelled: 'text-foreground-subtlest',
};

function StatusIcon({ status }: { status: string }) {
  if (status === 'passed' || status === 'succeeded' || status === 'completed' || status === 'approved')
    return <CheckCircle2 size={12} className="text-success shrink-0" />;
  if (status === 'failed' || status === 'denied') return <XCircle size={12} className="text-danger shrink-0" />;
  if (status === 'pending' || status === 'running' || status === 'awaiting-approval')
    return <Clock size={12} className="text-warning shrink-0" />;
  return <Clock size={12} className="text-foreground-subtlest shrink-0" />;
}

export function LifecyclePanel({ workspaceRoot }: { workspaceRoot?: string }) {
  const rootQs = workspaceRoot ? `&root=${encodeURIComponent(workspaceRoot)}` : '';
  const post = workspaceRoot ? { root: workspaceRoot } : {};

  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [run, setRun] = useState<LifecycleRun | null>(null);
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [checkTool, setCheckTool] = useState('');
  const [checkInput, setCheckInput] = useState('{}');
  const [approvalEnv, setApprovalEnv] = useState('staging');
  const [approvalSummary, setApprovalSummary] = useState('');
  const [mutationTool, setMutationTool] = useState('terraform.apply');
  const [mutationInput, setMutationInput] = useState('{}');
  const [approverName, setApproverName] = useState('');
  const [recommendations, setRecommendations] = useState<Array<{
    id: string;
    stage: 'check' | 'proof';
    toolId: string;
    kind: string;
    title: string;
    input: Record<string, unknown>;
    reason: string;
    confidence: string;
    suggested: boolean;
    supportingFiles: string[];
    supportingNodes: string[];
    evidence: Array<{ file: string; line?: number; snippet?: string }>;
  }>>([]);
  const [expandedWhy, setExpandedWhy] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    change: true,
    checks: true,
    approvals: true,
    actions: true,
    proof: true,
  });

  const refreshRuns = useCallback(async () => {
    try {
      const res = await fetch(`/api/lifecycle?view=runs${rootQs}`);
      const data = (await res.json()) as { ok: boolean; runs?: RunSummary[] };
      if (data.ok) setRuns(data.runs ?? []);
    } catch {
      // offline
    }
  }, [rootQs]);

  const refreshTools = useCallback(async () => {
    try {
      const res = await fetch(`/api/lifecycle?view=tools${rootQs}`);
      const data = (await res.json()) as { ok: boolean; tools?: ToolInfo[] };
      if (data.ok) setTools(data.tools ?? []);
    } catch {
      // offline
    }
  }, [rootQs]);

  const refreshRun = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/lifecycle?view=run&runId=${encodeURIComponent(id)}${rootQs}`);
      const data = (await res.json()) as { ok: boolean; run?: LifecycleRun };
      if (data.ok && data.run) setRun(data.run);
    } catch {
      // offline
    }
  }, [rootQs]);

  useEffect(() => {
    void refreshRuns();
    void refreshTools();
  }, [refreshRuns, refreshTools]);

  useEffect(() => {
    if (selectedId) void refreshRun(selectedId);
    else setRun(null);
  }, [selectedId, refreshRun]);

  const postAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/lifecycle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...post, ...payload }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!data.ok) setError(data.error ?? 'Request failed');
      await refreshRuns();
      if (selectedId) await refreshRun(selectedId);
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  const createRun = async () => {
    if (!goal.trim()) return;
    const data = await postAction({ action: 'create', goal: goal.trim(), actor: 'developer' });
    const created = (data as { run?: { id: string } }).run;
    if (created?.id) {
      await postAction({ action: 'captureChange', runId: created.id });
      setSelectedId(created.id);
      setGoal('');
      setShowNew(false);
    }
  };

  const loadRecommendations = async () => {
    if (!run) return;
    const data = await postAction({ action: 'recommend', runId: run.id });
    const analysis = (data as { analysis?: { recommendations?: typeof recommendations } }).analysis;
    if (analysis?.recommendations) setRecommendations(analysis.recommendations);
  };

  const runCheck = async () => {
    if (!run || !checkTool) return;
    let input: Record<string, unknown> = {};
    try {
      input = JSON.parse(checkInput || '{}') as Record<string, unknown>;
    } catch {
      setError('Check input must be valid JSON');
      return;
    }
    await postAction({ action: 'runCheck', runId: run.id, toolId: checkTool, input });
  };

  const requestApproval = async () => {
    if (!run) return;
    let input: Record<string, unknown> = {};
    try {
      input = JSON.parse(mutationInput || '{}') as Record<string, unknown>;
    } catch {
      setError('Mutation input must be valid JSON');
      return;
    }
    await postAction({
      action: 'requestApproval',
      runId: run.id,
      environment: approvalEnv,
      summary: approvalSummary || `${mutationTool} on ${approvalEnv}`,
      toolId: mutationTool,
      input,
    });
    setApprovalSummary('');
  };

  const decide = async (approvalId: string, decision: 'approved' | 'denied') => {
    const selectedRun = run;
    if (!selectedRun) {
      setError('Select a lifecycle run before reviewing approvals.');
      return;
    }
    const approval = selectedRun.approvals.find((candidate) => candidate.id === approvalId);
    if (!approval) {
      setError('Approval request is no longer available. Refresh the run and review it again.');
      return;
    }
    const lordApi = (window as unknown as {
      lord?: {
        lifecycleApprovalProof?: (payload: {
          root?: string;
          runId: string;
          approvalId: string;
          decision: 'approved' | 'denied';
          principal: string;
          toolId: string;
          environment: string;
        }) => Promise<{ ok: boolean; cancelled?: boolean; error?: string; proof?: unknown }>;
      };
    }).lord;
    if (!lordApi?.lifecycleApprovalProof) {
      setError('Remote mutation approval requires the LORD desktop app and its native confirmation dialog.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const confirmation = await lordApi.lifecycleApprovalProof({
        ...(workspaceRoot ? { root: workspaceRoot } : {}),
        runId: selectedRun.id,
        approvalId,
        decision,
        principal: approverName || 'developer',
        toolId: approval.mutation.toolId,
        environment: approval.mutation.environment,
      });
      if (confirmation.cancelled) return;
      if (!confirmation.ok || !confirmation.proof) {
        throw new Error(confirmation.error ?? 'Native approval confirmation failed.');
      }
      await postAction({
        action: 'decideApproval',
        runId: selectedRun.id,
        approvalId,
        decision,
        approver: approverName || 'developer',
        proof: confirmation.proof,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const executeAction = async (approvalId: string) => {
    await postAction({ action: 'executeAction', runId: run?.id, approvalId });
  };

  const toggle = (key: string) => setOpenSections((s) => ({ ...s, [key]: !s[key] }));
  const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
    <div className="border-t border-border">
      <button
        onClick={() => toggle(id)}
        className="w-full flex items-center gap-1 px-2 h-6 text-ui-xs font-medium text-foreground-subtle hover:text-foreground bg-header"
      >
        {openSections[id] ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span>{title}</span>
      </button>
      {openSections[id] && <div className="px-2 py-1.5 flex flex-col gap-1">{children}</div>}
    </div>
  );

  const remoteTools = tools.filter((t) => t.risk === 'remote-mutate');
  const checkTools = tools.filter((t) => t.risk !== 'remote-mutate');

  return (
    <div className="flex flex-col flex-1 min-h-0 text-ui-sm">
      {/* Run list */}
      <div className="flex items-center justify-between px-2 h-8 border-b border-border shrink-0">
        <span className="text-ui-xs font-medium text-foreground-subtle">Lifecycle Runs</span>
        <div className="flex items-center gap-1">
          <button onClick={() => { void refreshRuns(); void refreshRun(selectedId ?? ''); }} title="Refresh" className="text-foreground-subtle hover:text-foreground p-0.5">
            <RefreshCw size={12} />
          </button>
          <button onClick={() => setShowNew((v) => !v)} title="New run" className="text-brand hover:underline text-ui-xs flex items-center gap-0.5">
            <Plus size={12} /> New
          </button>
        </div>
      </div>

      {showNew && (
        <div className="px-2 py-1.5 border-b border-border flex flex-col gap-1.5">
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Goal, e.g. deploy API to staging"
            className="w-full bg-input border border-input-border rounded px-2 py-1 text-ui-sm text-foreground outline-none focus:border-input-border-focused"
          />
          <button
            disabled={busy || !goal.trim()}
            onClick={() => void createRun()}
            className="py-1 rounded bg-primary text-primary-foreground font-medium text-ui-xs disabled:opacity-40"
          >
            Create run & capture change
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto min-h-0">
        {runs.length === 0 && (
          <p className="px-3 py-2 text-ui-xs text-foreground-subtlest">
            No lifecycle runs yet. Create one to record change → checks → approval → proof.
          </p>
        )}
        {runs.map((r) => (
          <button
            key={r.id}
            onClick={() => setSelectedId(r.id === selectedId ? null : r.id)}
            className={`w-full text-left px-2.5 py-1.5 border-b border-border/50 hover:bg-surface-hover ${
              r.id === selectedId ? 'bg-selected/60' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-foreground font-medium">{r.title}</span>
              <span className={`text-ui-xs shrink-0 ${STATUS_STYLE[r.status] ?? ''}`}>{r.status}</span>
            </div>
            <div className="flex items-center gap-2 text-ui-xs text-foreground-subtlest mt-0.5">
              <span className="truncate">{r.goal}</span>
            </div>
            <div className="flex items-center gap-2 text-ui-xs text-foreground-subtlest">
              <span>{r.checkCount} checks</span>
              {r.failedChecks > 0 && <span className="text-danger">{r.failedChecks} failed</span>}
              {r.pendingApprovals > 0 && <span className="text-warning">{r.pendingApprovals} awaiting approval</span>}
              <span>{r.actionCount} actions</span>
              <span>{r.proofCount} proof</span>
            </div>
          </button>
        ))}
      </div>

      {/* Run detail */}
      {run && (
        <div className="border-t border-border flex flex-col max-h-[55%] overflow-y-auto shrink-0">
          <div className="px-2 py-1.5 border-b border-border flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-ui-sm font-medium text-foreground truncate">{run.title}</div>
              <div className="text-ui-xs text-foreground-subtlest truncate">{run.id} · actor: {run.actor}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {run.status !== 'completed' && run.status !== 'cancelled' && (
                <>
                  <button
                    disabled={busy}
                    onClick={() => void postAction({ action: 'complete', runId: run.id })}
                    className="px-2 py-0.5 rounded bg-success/20 text-success text-ui-xs hover:bg-success/30 disabled:opacity-40"
                  >
                    Complete
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void postAction({ action: 'cancel', runId: run.id })}
                    className="px-2 py-0.5 rounded bg-surface hover:bg-surface-hover border border-border text-ui-xs disabled:opacity-40"
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
          </div>
          {error && <p className="px-2 py-1 text-ui-xs text-danger">{error}</p>}
          {run.completion && (
            <p className="px-2 py-1 text-ui-xs text-success">Completed: {run.completion.summary}</p>
          )}

          <Section id="change" title={`Change — ${run.change.workspace.branch ?? 'no git'}${run.change.workspace.dirty ? ' (dirty)' : ''}`}>
            {run.change.summary && <p className="text-ui-xs text-foreground">{run.change.summary}</p>}
            {run.change.diffs.length > 0 && (
              <div className="flex flex-col gap-0.5">
                {run.change.diffs.slice(0, 30).map((d) => (
                  <div key={d.path} className="flex items-center gap-1.5 text-ui-xs">
                    <GitCommitHorizontal size={11} className="text-foreground-subtlest shrink-0" />
                    <span className="truncate text-foreground">{d.path}</span>
                    <span className="font-mono text-warning shrink-0">{d.status}</span>
                  </div>
                ))}
                {run.change.diffs.length > 30 && (
                  <p className="text-ui-xs text-foreground-subtlest">…and {run.change.diffs.length - 30} more</p>
                )}
              </div>
            )}
            {(run.change.diagnostics.length > 0 || run.change.proposedEdits.length > 0) && (
              <p className="text-ui-xs text-foreground-subtlest">
                {run.change.diagnostics.length} diagnostics · {run.change.proposedEdits.length} proposed edits
              </p>
            )}
          </Section>

          <Section id="checks" title={`Checks (${run.checks.length})`}>
            {run.checks.map((c) => (
              <div key={c.id} className="flex items-start gap-1.5 text-ui-xs">
                <StatusIcon status={c.resultStatus} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-foreground truncate">{c.name}</span>
                    <span className="text-foreground-subtlest">{c.toolId}</span>
                  </div>
                  {c.outputSummary && <div className="text-foreground-subtlest truncate">{c.outputSummary}</div>}
                  {c.error && <div className="text-danger truncate">{c.error}</div>}
                </div>
              </div>
            ))}
            <div className="flex flex-col gap-1 pt-1">
              <button
                disabled={busy}
                onClick={() => void loadRecommendations()}
                className="py-1 rounded border border-border bg-surface hover:bg-surface-hover text-ui-xs text-foreground disabled:opacity-40"
              >
                Recommend checks from DevOps graph
              </button>
              {recommendations.map((rec) => (
                <div key={rec.id} className="rounded border border-border p-1.5 flex flex-col gap-1 text-ui-xs">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-medium text-foreground truncate">{rec.title}</span>
                    <span
                      className={`px-1 rounded text-[10px] ${
                        rec.suggested ? 'bg-warning/20 text-warning' : 'bg-success/20 text-success'
                      }`}
                    >
                      {rec.suggested ? 'suggestion' : rec.confidence}
                    </span>
                  </div>
                  <div className="text-foreground-subtle">{rec.reason}</div>
                  <div className="flex items-center gap-2">
                    {rec.stage === 'check' && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          void postAction({
                            action: 'runCheck',
                            runId: run.id,
                            name: rec.title,
                            kind: rec.kind,
                            toolId: rec.toolId,
                            input: rec.input,
                          })
                        }
                        className="text-brand hover:underline"
                      >
                        Run
                      </button>
                    )}
                    <button
                      onClick={() => setExpandedWhy(expandedWhy === rec.id ? null : rec.id)}
                      className="text-foreground-subtle hover:text-foreground underline"
                    >
                      {expandedWhy === rec.id ? 'Hide evidence' : 'Why?'}
                    </button>
                  </div>
                  {expandedWhy === rec.id && (
                    <div className="bg-background rounded p-1 text-[10px] text-foreground-subtlest flex flex-col gap-0.5">
                      <div>Files: {rec.supportingFiles.join(', ') || 'none'}</div>
                      {rec.supportingNodes.length > 0 && (
                        <div>Symbols/Nodes: {rec.supportingNodes.join(', ')}</div>
                      )}
                      {rec.evidence.map((ev, idx) => (
                        <div key={idx} className="font-mono truncate">
                          {ev.file}
                          {ev.line ? `:${ev.line}` : ''} {ev.snippet ? `— ${ev.snippet}` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <select
                value={checkTool}
                onChange={(e) => setCheckTool(e.target.value)}
                className="bg-input border border-input-border rounded px-1.5 py-1 text-ui-xs text-foreground outline-none"
              >
                <option value="">Run a check…</option>
                {checkTools.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} ({t.risk})
                  </option>
                ))}
              </select>
              {checkTool && (
                <>
                  <textarea
                    value={checkInput}
                    onChange={(e) => setCheckInput(e.target.value)}
                    rows={3}
                    spellCheck={false}
                    className="bg-input border border-input-border rounded px-1.5 py-1 font-mono text-ui-xs text-foreground outline-none"
                    placeholder='Tool input JSON, e.g. {"path":"package.json"}'
                  />
                  <button
                    disabled={busy || !checkTool}
                    onClick={() => void runCheck()}
                    className="flex items-center justify-center gap-1 py-1 rounded bg-primary text-primary-foreground text-ui-xs disabled:opacity-40"
                  >
                    <Play size={11} /> Run check
                  </button>
                </>
              )}
            </div>
          </Section>

          <Section id="approvals" title={`Approvals & Actions (${run.approvals.length})`}>
            {run.approvals.map((a) => (
              <div key={a.id} className="rounded border border-border p-1.5 flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-ui-xs">
                  <StatusIcon status={a.decision} />
                  <span className="text-foreground font-medium">{a.mutation.environment}</span>
                  <span className="text-foreground-subtlest">{a.mutation.toolId}</span>
                </div>
                <p className="text-ui-xs text-foreground-subtle">{a.mutation.summary}</p>
                <pre className="bg-background rounded p-1 font-mono text-[10px] text-foreground-subtlest overflow-auto max-h-24 whitespace-pre-wrap break-all">
                  {JSON.stringify(a.mutation.input, null, 2)}
                </pre>
                {a.mutation.rollback && (
                  <p className="text-ui-xs text-foreground-subtlest">Rollback: {a.mutation.rollback}</p>
                )}
                <p className="text-ui-xs text-foreground-subtlest">
                  requested by {a.requestedBy}
                  {a.approver ? ` · decided by ${a.approver}` : ''}
                  {a.note ? ` · ${a.note}` : ''}
                </p>
                {a.decision === 'pending' && (
                  <div className="flex items-center gap-1">
                    <input
                      value={approverName}
                      onChange={(e) => setApproverName(e.target.value)}
                      placeholder="Approval display name"
                      className="flex-1 bg-input border border-input-border rounded px-1.5 py-0.5 text-ui-xs text-foreground outline-none"
                    />
                    <button
                      disabled={busy}
                      onClick={() => void decide(a.id, 'approved')}
                      className="px-2 py-0.5 rounded bg-success/20 text-success text-ui-xs hover:bg-success/30 disabled:opacity-40"
                    >
                      Approve
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void decide(a.id, 'denied')}
                      className="px-2 py-0.5 rounded bg-danger/20 text-danger text-ui-xs hover:bg-danger/30 disabled:opacity-40"
                    >
                      Deny
                    </button>
                  </div>
                )}
                {a.decision === 'approved' && (
                  <button
                    disabled={busy}
                    onClick={() => void executeAction(a.id)}
                    className="flex items-center justify-center gap-1 py-1 rounded bg-danger/20 text-danger text-ui-xs hover:bg-danger/30 disabled:opacity-40"
                  >
                    <ShieldCheck size={11} /> Execute approved mutation
                  </button>
                )}
              </div>
            ))}
            {remoteTools.length > 0 && (
              <div className="flex flex-col gap-1 pt-1">
                <select
                  value={mutationTool}
                  onChange={(e) => setMutationTool(e.target.value)}
                  className="bg-input border border-input-border rounded px-1.5 py-1 text-ui-xs text-foreground outline-none"
                >
                  {remoteTools.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id}
                    </option>
                  ))}
                </select>
                <input
                  value={approvalEnv}
                  onChange={(e) => setApprovalEnv(e.target.value)}
                  placeholder="Target environment (e.g. staging)"
                  className="bg-input border border-input-border rounded px-1.5 py-1 text-ui-xs text-foreground outline-none"
                />
                <input
                  value={approvalSummary}
                  onChange={(e) => setApprovalSummary(e.target.value)}
                  placeholder="What will change and where"
                  className="bg-input border border-input-border rounded px-1.5 py-1 text-ui-xs text-foreground outline-none"
                />
                <textarea
                  value={mutationInput}
                  onChange={(e) => setMutationInput(e.target.value)}
                  rows={3}
                  spellCheck={false}
                  className="bg-input border border-input-border rounded px-1.5 py-1 font-mono text-ui-xs text-foreground outline-none"
                  placeholder='Tool input JSON, e.g. {"cwd":"infra"}'
                />
                <button
                  disabled={busy}
                  onClick={() => void requestApproval()}
                  className="py-1 rounded bg-warning/20 text-warning text-ui-xs hover:bg-warning/30 disabled:opacity-40"
                >
                  Request approval (remote-mutate)
                </button>
              </div>
            )}
            {run.actions.map((a) => (
              <div key={a.id} className="flex items-start gap-1.5 text-ui-xs pt-1">
                <StatusIcon status={a.status} />
                <div className="min-w-0 flex-1">
                  <div className="text-foreground">
                    {a.toolId} <span className="text-foreground-subtlest">by {a.actor}</span>
                  </div>
                  {a.outputSummary && <div className="text-foreground-subtlest truncate">{a.outputSummary}</div>}
                  {a.error && <div className="text-danger truncate">{a.error}</div>}
                  {a.rollback && <div className="text-foreground-subtlest truncate">Rollback: {a.rollback}</div>}
                </div>
              </div>
            ))}
          </Section>

          <Section id="proof" title={`Proof (${run.proof.length})`}>
            {run.proof.map((p) => (
              <div key={p.id} className="flex items-start gap-1.5 text-ui-xs">
                <StatusIcon status={p.status} />
                <div className="min-w-0 flex-1">
                  <div className="text-foreground">
                    {p.kind} · {p.environment}
                    {p.target ? ` · ${p.target}` : ''}
                  </div>
                  <div className="text-foreground-subtlest truncate">{p.summary}</div>
                </div>
              </div>
            ))}
          </Section>

          {run.artifacts.length > 0 && (
            <div className="px-2 py-1.5 border-t border-border flex flex-col gap-0.5">
              <span className="text-ui-xs font-medium text-foreground-subtle flex items-center gap-1">
                <FileJson size={11} /> Artifacts ({run.artifacts.length})
              </span>
              {run.artifacts.slice(0, 20).map((a) => (
                <div key={a.id} className="flex items-center justify-between text-ui-xs">
                  <span className="truncate text-foreground-subtle">{a.name}</span>
                  <span className="text-foreground-subtlest font-mono">{Math.round(a.sizeBytes / 1024)}KB</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
