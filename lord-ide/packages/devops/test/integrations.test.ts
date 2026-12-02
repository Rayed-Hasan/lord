import { describe, expect, it, vi } from 'vitest';
import {
  AnsibleService,
  ArgoCDClient,
  CircleCIClient,
  executeDevOpsAction,
  JenkinsClient,
  parseAnsibleInventoryJson,
  parseAnsiblePlayRecap,
  parseTerraformPlan,
  parseTerraformValidateJson,
  PrometheusClient,
  TerraformService,
  toCircleCIConfig,
  toJenkinsfile,
  type CommandExecutor,
  type PipelineDefinition,
} from '../src/index.js';

function makeMockExecutor(stdout = '', exitCode = 0): CommandExecutor & { calls: Array<{ cmd: string; args: string[] }> } {
  const calls: Array<{ cmd: string; args: string[] }> = [];
  return {
    calls,
    async exec(cmd, args) {
      calls.push({ cmd, args });
      return { command: `${cmd} ${args.join(' ')}`, exitCode, stdout, stderr: '', durationMs: 5 };
    },
  };
}

describe('DevOps native integrations', () => {
  it('parses Terraform plan, validate, and runs TerraformService', async () => {
    const plan = parseTerraformPlan('Plan: 3 to add, 1 to change, 0 to destroy.');
    expect(plan).toMatchObject({ hasChanges: true, toAdd: 3, toChange: 1, toDestroy: 0 });
    expect(parseTerraformPlan('No changes. Your infrastructure matches the configuration.').hasChanges).toBe(false);

    const val = parseTerraformValidateJson(JSON.stringify({ valid: true, error_count: 0, warning_count: 0, diagnostics: [] }));
    expect(val.valid).toBe(true);

    const exec = makeMockExecutor('Plan: 1 to add, 0 to change, 0 to destroy.');
    const tf = new TerraformService(exec);
    const res = await tf.plan('/repo/infra', { varFile: 'prod.tfvars' });
    expect(res.toAdd).toBe(1);
    expect(exec.calls[0]?.args).toContain('-var-file=prod.tfvars');
  });

  it('parses Ansible play recap, inventory, and runs AnsibleService', async () => {
    const recap = parseAnsiblePlayRecap(
      'PLAY RECAP *****\nweb-1 : ok=4 changed=2 unreachable=0 failed=0 skipped=1',
    );
    expect(recap[0]).toEqual({ host: 'web-1', ok: 4, changed: 2, unreachable: 0, failed: 0, skipped: 1 });

    const inv = parseAnsibleInventoryJson(JSON.stringify({ _meta: {}, web: { hosts: ['web-1', 'web-2'] } }));
    expect(inv['web']).toEqual(['web-1', 'web-2']);

    const exec = makeMockExecutor('PLAY RECAP ***\napp : ok=2 changed=1 unreachable=0 failed=0 skipped=0');
    const ansible = new AnsibleService(exec);
    const out = await ansible.runPlaybook('/repo', 'deploy.yml', { inventory: 'hosts.ini', check: true });
    expect(out.recap[0]?.changed).toBe(1);
    expect(exec.calls[0]?.args).toContain('--check');
  });

  it('queries Prometheus HTTP API', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ status: 'success', data: { resultType: 'vector', result: [{ metric: { job: 'node' }, value: [1, '1'] }] } }), { status: 200 }),
    );
    const prom = new PrometheusClient({ baseUrl: 'http://prom:9090', fetchImpl: fetchMock as unknown as typeof fetch });
    const res = await prom.query('up');
    expect(res.resultType).toBe('vector');
    expect(res.result[0]?.metric['job']).toBe('node');
  });

  it('interacts with ArgoCD, Jenkins, and CircleCI APIs', async () => {
    const argoFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              metadata: { name: 'api-prod', namespace: 'argocd' },
              spec: { project: 'default', source: { repoURL: 'https://git/repo', path: 'k8s', targetRevision: 'main' } },
              status: { sync: { status: 'Synced' }, health: { status: 'Healthy' } },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const argo = new ArgoCDClient({ serverUrl: 'https://argo.local', fetchImpl: argoFetch as unknown as typeof fetch });
    const apps = await argo.listApplications();
    expect(apps[0]?.name).toBe('api-prod');
    expect(apps[0]?.healthStatus).toBe('Healthy');

    const jenkinsFetch = vi.fn(async (url: string) => {
      if (url.includes('crumbIssuer')) return new Response(JSON.stringify({ crumbRequestField: 'Jenkins-Crumb', crumb: 'abc' }), { status: 200 });
      return new Response(JSON.stringify({ jobs: [{ name: 'build-main', url: 'http://j/job/build-main', color: 'blue', buildable: true }] }), { status: 200 });
    });
    const jenkins = new JenkinsClient({ baseUrl: 'http://jenkins.local', fetchImpl: jenkinsFetch as unknown as typeof fetch });
    const jobs = await jenkins.listJobs();
    expect(jobs[0]?.name).toBe('build-main');
    const queued = await jenkins.triggerBuild('build-main');
    expect(queued.queued).toBe(true);

    const circleFetch = vi.fn(async () =>
      new Response(JSON.stringify({ items: [{ id: 'p-1', number: 42, state: 'created', created_at: '2026-01-01T00:00:00Z' }] }), { status: 200 }),
    );
    const circle = new CircleCIClient({ apiToken: 'tok', fetchImpl: circleFetch as unknown as typeof fetch });
    const pipes = await circle.listPipelines('gh/lord/ide');
    expect(pipes[0]?.number).toBe(42);
  });

  it('emits Jenkinsfile and CircleCI 2.1 config from PipelineDefinition and dispatches actions', async () => {
    const pipeline: PipelineDefinition = {
      name: 'CI',
      stages: [
        { id: 'test', name: 'Test', needs: [], steps: [{ name: 'Run tests', run: 'pnpm test' }] },
        { id: 'deploy', name: 'Deploy', needs: ['test'], steps: [{ name: 'Deploy', run: 'terraform apply -auto-approve' }] },
      ],
    };
    const jenkinsfile = toJenkinsfile(pipeline);
    expect(jenkinsfile).toContain('pipeline {');
    expect(jenkinsfile).toContain('stage("Test")');

    const circleYml = toCircleCIConfig(pipeline);
    expect(circleYml).toContain('version: 2.1');
    expect(circleYml).toContain('requires: [test]');

    const exec = makeMockExecutor();
    const out = await executeDevOpsAction(exec, { tool: 'pipeline', action: 'toCircleCI', params: { pipeline } });
    expect(String(out)).toContain('version: 2.1');
  });
});
