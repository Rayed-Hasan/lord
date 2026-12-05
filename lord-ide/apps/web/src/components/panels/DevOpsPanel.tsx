'use client';

import React, { useState } from 'react';
import { Play, ShieldCheck, Terminal, Loader2 } from 'lucide-react';

type DevOpsTool =
  | 'terraform'
  | 'kubernetes'
  | 'helm'
  | 'docker'
  | 'ansible'
  | 'security'
  | 'finops'
  | 'secrets'
  | 'jenkins'
  | 'circleci'
  | 'argocd'
  | 'prometheus'
  | 'observability';

const TOOL_ACTIONS: Record<DevOpsTool, Array<{ label: string; action: string; params?: Record<string, unknown> }>> = {
  terraform: [
    { label: 'Plan (Terraform)', action: 'plan', params: { binary: 'terraform' } },
    { label: 'Plan (OpenTofu)', action: 'plan', params: { binary: 'tofu' } },
    { label: 'Detect Drift', action: 'detectDrift', params: { binary: 'tofu' } },
    { label: 'State List', action: 'stateList' },
  ],
  kubernetes: [
    { label: 'Get Pods', action: 'getPods' },
    { label: 'Namespaces', action: 'getNamespaces' },
  ],
  helm: [
    { label: 'List Releases', action: 'list' },
    { label: 'Lint Chart', action: 'lint', params: { chart: '.' } },
  ],
  docker: [
    { label: 'List Containers', action: 'ps', params: { all: true } },
    { label: 'List Images', action: 'images' },
  ],
  ansible: [
    { label: 'Ping All', action: 'ping', params: { pattern: 'all' } },
    { label: 'List Inventory', action: 'listInventory' },
  ],
  security: [
    { label: 'Trivy FS Scan', action: 'trivyFs', params: { targetPath: '.' } },
    { label: 'Trivy IaC Config', action: 'trivyConfig', params: { targetPath: '.' } },
    { label: 'Checkov IaC Scan', action: 'checkov', params: { directory: '.' } },
    { label: 'Syft SBOM', action: 'syftSbom', params: { target: '.' } },
  ],
  finops: [
    { label: 'Infracost Breakdown', action: 'breakdown', params: { path: '.' } },
    { label: 'Infracost Diff', action: 'diff', params: { path: '.' } },
  ],
  secrets: [
    { label: 'Vault Status', action: 'vault:status' },
    { label: 'SOPS Decrypt', action: 'sops:decrypt', params: { filePath: 'secrets.enc.env' } },
  ],
  jenkins: [{ label: 'List Jobs', action: 'listJobs', params: { baseUrl: 'http://localhost:8080' } }],
  circleci: [{ label: 'List Pipelines', action: 'listPipelines', params: { projectSlug: 'gh/org/repo' } }],
  argocd: [{ label: 'List Apps', action: 'listApps' }],
  prometheus: [
    { label: 'Health Check', action: 'healthy', params: { baseUrl: 'http://localhost:9090' } },
    { label: 'Active Targets', action: 'targets', params: { baseUrl: 'http://localhost:9090' } },
    { label: 'Active Alerts', action: 'alerts', params: { baseUrl: 'http://localhost:9090' } },
  ],
  observability: [
    { label: 'Loki Labels', action: 'loki:labels', params: { baseUrl: 'http://localhost:3100' } },
    { label: 'Grafana Health', action: 'grafana:health', params: { baseUrl: 'http://localhost:3000' } },
    { label: 'OTel Search Traces', action: 'otel:searchTraces', params: { baseUrl: 'http://localhost:3200' } },
  ],
};

export function DevOpsPanel() {
  const [tool, setTool] = useState<DevOpsTool>('terraform');
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState<string>('Select a tool and run an action via /api/devops.');

  const runAction = async (action: string, params: Record<string, unknown> = {}) => {
    setLoading(true);
    try {
      const res = await fetch('/api/devops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, action, params }),
      });
      const data = (await res.json()) as unknown;
      setOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setOutput(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-3 flex flex-col gap-3 text-ui-sm">
      <div className="flex items-center gap-2 text-foreground font-medium">
        <ShieldCheck size={14} className="text-brand" />
        <span>DevOps Command Center</span>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-ui-xs text-foreground-subtle uppercase tracking-wider">Tool</span>
        <select
          value={tool}
          onChange={(e) => setTool(e.target.value as DevOpsTool)}
          className="bg-input border border-input-border rounded-md px-2 py-1.5 text-ui-sm text-foreground outline-none focus:border-input-border-focused"
        >
          <option value="terraform">Terraform / OpenTofu</option>
          <option value="kubernetes">Kubernetes (kubectl)</option>
          <option value="helm">Helm v3</option>
          <option value="docker">Docker</option>
          <option value="ansible">Ansible</option>
          <option value="security">Security (Trivy / Checkov / Syft)</option>
          <option value="finops">FinOps (Infracost)</option>
          <option value="secrets">Secrets (Vault / SOPS)</option>
          <option value="jenkins">Jenkins</option>
          <option value="circleci">CircleCI</option>
          <option value="argocd">ArgoCD</option>
          <option value="prometheus">Prometheus</option>
          <option value="observability">Observability (Loki / Grafana / OTel)</option>
        </select>
      </label>

      <div className="flex flex-col gap-1.5">
        {TOOL_ACTIONS[tool].map((item) => (
          <button
            key={item.action + item.label}
            disabled={loading}
            onClick={() => void runAction(item.action, item.params)}
            className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-surface hover:bg-surface-hover border border-border text-foreground text-left transition-colors disabled:opacity-50"
          >
            <span>{item.label}</span>
            {loading ? <Loader2 size={12} className="animate-spin text-brand" /> : <Play size={12} className="text-brand" />}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 text-ui-xs text-foreground-subtle uppercase tracking-wider">
          <Terminal size={12} />
          <span>Output</span>
        </div>
        <pre className="bg-background border border-border rounded-md p-2 text-ui-xs text-foreground-subtle overflow-auto max-h-56 whitespace-pre-wrap break-all">
          {output}
        </pre>
      </div>
    </div>
  );
}
