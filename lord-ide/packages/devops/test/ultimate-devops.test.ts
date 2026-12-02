import { describe, expect, it, vi } from 'vitest';
import {
  executeDevOpsAction,
  FinOpsService,
  GrafanaClient,
  HelmService,
  KubernetesService,
  LokiClient,
  OtelTraceClient,
  parseCheckovJson,
  parseInfracostJson,
  parseKubePodsJson,
  parseTrivyJson,
  SecurityScannerService,
  SopsService,
  TerraformService,
  VaultService,
  type CommandExecutor,
} from '../src/index.js';

function makeExecutor(
  stdout = '',
  exitCode = 0,
): CommandExecutor & { calls: Array<{ cmd: string; args: string[] }> } {
  const calls: Array<{ cmd: string; args: string[] }> = [];
  return {
    calls,
    async exec(cmd, args) {
      calls.push({ cmd, args });
      return { command: `${cmd} ${args.join(' ')}`, exitCode, stdout, stderr: '', durationMs: 4 };
    },
  };
}

describe('Ultimate DevOps IDE integrations', () => {
  it('supports Kubernetes (kubectl) pods, logs, exec, port-forward, and Helm', async () => {
    const podsJson = JSON.stringify({
      items: [
        {
          metadata: { name: 'api-0', namespace: 'prod' },
          spec: { nodeName: 'node-a' },
          status: { phase: 'Running', containerStatuses: [{ ready: true, restartCount: 1 }] },
        },
      ],
    });
    expect(parseKubePodsJson(podsJson)[0]).toEqual({
      name: 'api-0',
      namespace: 'prod',
      phase: 'Running',
      ready: true,
      restarts: 1,
      nodeName: 'node-a',
    });

    const exec = makeExecutor(podsJson);
    const k8s = new KubernetesService(exec);
    const pods = await k8s.getPods('/repo', 'prod');
    expect(pods[0]?.name).toBe('api-0');
    await k8s.getPodLogs('/repo', 'api-0', { namespace: 'prod', tail: 50 });
    expect(exec.calls[1]?.args).toEqual(['logs', 'api-0', '--tail=50', '-n', 'prod']);
    expect(KubernetesService.portForwardArgs('svc/api', 8080, 80, 'prod')).toEqual({
      command: 'kubectl',
      args: ['port-forward', 'svc/api', '8080:80', '-n', 'prod'],
    });

    const helmExec = makeExecutor('[]');
    const helm = new HelmService(helmExec);
    await helm.upgrade('/repo', 'web', './charts/web', { namespace: 'prod', atomic: true });
    expect(helmExec.calls[0]?.cmd).toBe('helm');
    expect(helmExec.calls[0]?.args).toContain('--atomic');
  });

  it('parses Trivy, Checkov, and Syft security & SBOM reports', async () => {
    const trivy = parseTrivyJson(
      JSON.stringify({
        Results: [
          {
            Target: 'node:20',
            Vulnerabilities: [{ VulnerabilityID: 'CVE-2026-0001', Title: 'Test CVE', Severity: 'HIGH', PkgName: 'openssl' }],
          },
        ],
      }),
    );
    expect(trivy.totalFindings).toBe(1);
    expect(trivy.bySeverity['HIGH']).toBe(1);

    const checkov = parseCheckovJson(
      JSON.stringify({ results: { failed_checks: [{ check_id: 'CKV_AWS_1', check_name: 'S3 encrypted', file_path: 'main.tf' }] } }),
    );
    expect(checkov.totalFindings).toBe(1);

    const exec = makeExecutor(JSON.stringify({ components: [{ name: 'express' }, { name: 'lodash' }] }));
    const sec = new SecurityScannerService(exec);
    const sbom = await sec.syftGenerateSbom('/repo', 'app:latest');
    expect(sbom.packageCount).toBe(2);
  });

  it('supports OpenTofu, drift detection, and Infracost FinOps', async () => {
    const tofuExec = makeExecutor('Plan: 0 to add, 1 to change, 0 to destroy.', 2);
    const tofu = new TerraformService(tofuExec, 'tofu');
    const drift = await tofu.detectDrift('/repo/infra');
    expect(drift.drifted).toBe(true);
    expect(drift.summary.toChange).toBe(1);
    expect(tofuExec.calls[0]?.cmd).toBe('tofu');

    const costJson = JSON.stringify({
      currency: 'USD',
      totalMonthlyCost: '142.50',
      diffTotalMonthlyCost: '+18.00',
      projects: [{ name: 'infra', breakdown: { totalMonthlyCost: '142.50' }, diff: { totalMonthlyCost: '+18.00' } }],
    });
    expect(parseInfracostJson(costJson).totalMonthlyCost).toBe('142.50');
    const finopsExec = makeExecutor(costJson);
    const finops = new FinOpsService(finopsExec);
    expect((await finops.breakdown('/repo/infra')).diffTotalMonthlyCost).toBe('+18.00');
  });

  it('supports Vault and SOPS secrets management', async () => {
    const vaultExec = makeExecutor(JSON.stringify({ data: { data: { DB_PASS: 'secret' } } }));
    const vault = new VaultService(vaultExec);
    expect(await vault.readSecret('/repo', 'secret/data/app')).toEqual({ DB_PASS: 'secret' });

    const sopsExec = makeExecutor('API_KEY=123');
    const sops = new SopsService(sopsExec);
    expect(await sops.decrypt('/repo', 'secrets.enc.env')).toBe('API_KEY=123');
  });

  it('queries Loki, Grafana, OpenTelemetry traces, and dispatches new tools', async () => {
    const lokiFetch = vi.fn(async () =>
      new Response(JSON.stringify({ data: { result: [{ stream: { app: 'api' }, values: [['1', 'started']] }] } }), { status: 200 }),
    );
    const loki = new LokiClient({ baseUrl: 'http://loki:3100', fetchImpl: lokiFetch as unknown as typeof fetch });
    expect((await loki.queryRange('{app="api"}'))[0]?.stream['app']).toBe('api');

    const grafFetch = vi.fn(async () => new Response(JSON.stringify([{ uid: 'd1', title: 'API', url: '/d/d1' }]), { status: 200 }));
    const graf = new GrafanaClient({ baseUrl: 'http://graf:3000', fetchImpl: grafFetch as unknown as typeof fetch });
    expect((await graf.listDashboards())[0]?.uid).toBe('d1');

    const otelFetch = vi.fn(async () => new Response(JSON.stringify({ traces: [{ traceID: 'abc123', durationMs: 42 }] }), { status: 200 }));
    const otel = new OtelTraceClient({ baseUrl: 'http://tempo:3200', fetchImpl: otelFetch as unknown as typeof fetch });
    expect((await otel.searchTraces())[0]?.traceID).toBe('abc123');

    const exec = makeExecutor();
    const pf = await executeDevOpsAction(exec, {
      tool: 'kubernetes',
      action: 'portForwardArgs',
      params: { resource: 'pod/api', localPort: 3001, remotePort: 3000 },
    });
    expect(pf).toEqual({ command: 'kubectl', args: ['port-forward', 'pod/api', '3001:3000'] });
  });
});
