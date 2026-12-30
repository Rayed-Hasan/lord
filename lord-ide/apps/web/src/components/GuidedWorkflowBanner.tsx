// LORD IDE — Guided First-Run Workflow Banner
// Connects Editor, Agent, Git, Lifecycle Run, Terminal, and Deploy Plan in one
// clear 5-step beginner workflow on the sample service (examples/lord-api).

'use client';

import React, { useState } from 'react';
import {
  Rocket,
  CheckCircle2,
  Circle,
  Loader2,
  AlertCircle,
  X,
  ArrowRight,
  FileCode2,
  Bot,
  GitBranch,
  FlaskConical,
  ShieldCheck,
} from 'lucide-react';

export interface GuidedWorkflowState {
  open: boolean;
  step: number; // 0..5; stages advance only after their evidence is recorded
  runId: string | null;
  busy: boolean;
  error: string;
  checkSummary: string;
  deployPlanSummary: string;
  editApplied: boolean;
  diffReviewPending: boolean;
  diffReviewed: boolean;
  checksPassed: boolean;
}

interface GuidedWorkflowBannerProps {
  state: GuidedWorkflowState;
  onStartSampleService: () => Promise<void>;
  onAskAgentEdit: () => void;
  onReviewDiff: () => void;
  onConfirmDiffReview: () => void;
  onRunChecks: () => Promise<void>;
  onInspectDeployPlan: () => Promise<void>;
  onDismiss: () => void;
}

const STEPS = [
  { id: 'open', label: '1. Open Sample Service', icon: FileCode2 },
  { id: 'agent', label: '2. Ask Agent to Edit', icon: Bot },
  { id: 'diff', label: '3. Review Diff & Git', icon: GitBranch },
  { id: 'checks', label: '4. Run Checks', icon: FlaskConical },
  { id: 'deploy', label: '5. Deploy Plan Preview', icon: ShieldCheck },
];

export function GuidedWorkflowBanner({
  state,
  onStartSampleService,
  onAskAgentEdit,
  onReviewDiff,
  onConfirmDiffReview,
  onRunChecks,
  onInspectDeployPlan,
  onDismiss,
}: GuidedWorkflowBannerProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (!state.open) return null;

  return (
    <div
      className="border-b border-border bg-header px-3 py-2 flex flex-col gap-2 shrink-0"
      data-testid="guided-workflow-banner"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Rocket size={14} className="text-brand shrink-0" />
          <span className="text-ui-xs font-semibold text-foreground">
            First Workflow: Sample Service → Edit → Diff → Checks → Deploy Plan
          </span>
          {state.runId && (
            <span className="text-[11px] font-mono text-foreground-subtlest">
              ({state.runId})
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="text-[11px] text-foreground-subtle hover:text-foreground"
          >
            {collapsed ? 'Expand' : 'Collapse'}
          </button>
          <button
            onClick={onDismiss}
            className="text-foreground-subtle hover:text-foreground p-0.5"
            aria-label="Dismiss guided workflow"
            title="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {STEPS.map((s, idx) => {
              const Icon = s.icon;
              const done = idx < state.step;
              const active = idx === state.step;
              return (
                <div
                  key={s.id}
                  className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] ${
                    done
                      ? 'border-success/40 bg-success/10 text-success'
                      : active
                        ? 'border-brand bg-selected/50 text-foreground font-medium'
                        : 'border-border text-foreground-subtlest'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 size={11} />
                  ) : active && state.busy ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <Circle size={10} />
                  )}
                  <Icon size={11} />
                  <span>{s.label}</span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-ui-xs">
            <button
              disabled={state.busy}
              onClick={() => void onStartSampleService()}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-primary-foreground font-medium disabled:opacity-40"
              data-testid="workflow-start-sample"
            >
              <span>Open Sample Service</span>
              <ArrowRight size={11} />
            </button>
            <button
              disabled={state.busy || !state.runId || state.editApplied}
              onClick={onAskAgentEdit}
              className="px-2.5 py-1 rounded border border-border bg-surface hover:bg-surface-hover text-foreground disabled:opacity-40"
              data-testid="workflow-ask-agent"
            >
              Ask Agent to Edit
            </button>
            <button
              disabled={state.busy || !state.editApplied || state.diffReviewed}
              onClick={onReviewDiff}
              className="px-2.5 py-1 rounded border border-border bg-surface hover:bg-surface-hover text-foreground disabled:opacity-40"
              data-testid="workflow-review-diff"
            >
              Open Diff & Git
            </button>
            {state.diffReviewPending && !state.diffReviewed && (
              <button
                disabled={state.busy}
                onClick={onConfirmDiffReview}
                className="px-2.5 py-1 rounded bg-success/20 text-success hover:bg-success/30 disabled:opacity-40"
                data-testid="workflow-confirm-diff-review"
              >
                Confirm Diff Review
              </button>
            )}
            <button
              disabled={state.busy || !state.diffReviewed || state.checksPassed}
              onClick={() => void onRunChecks()}
              className="px-2.5 py-1 rounded border border-border bg-surface hover:bg-surface-hover text-foreground disabled:opacity-40"
              data-testid="workflow-run-checks"
            >
              Run Checks
            </button>
            <button
              disabled={state.busy || !state.checksPassed}
              onClick={() => void onInspectDeployPlan()}
              className="px-2.5 py-1 rounded border border-border bg-surface hover:bg-surface-hover text-foreground disabled:opacity-40"
              data-testid="workflow-deploy-plan"
            >
              Inspect Deploy Plan
            </button>
          </div>

          {state.error && (
            <div className="flex items-center gap-1.5 text-[11px] text-danger bg-danger/10 border border-danger/30 rounded px-2 py-1">
              <AlertCircle size={12} className="shrink-0" />
              <span>{state.error}</span>
            </div>
          )}
          {state.checkSummary && (
            <div className="text-[11px] text-success bg-success/10 border border-success/30 rounded px-2 py-1">
              {state.checkSummary}
            </div>
          )}
          {state.deployPlanSummary && (
            <div className="text-[11px] text-foreground-subtle bg-surface border border-border rounded px-2 py-1 font-mono">
              {state.deployPlanSummary}
            </div>
          )}
        </>
      )}
    </div>
  );
}
