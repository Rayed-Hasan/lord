// LORD IDE — Unified DevOps Action Dispatcher (@lord/devops)
// Shared backend entry point used by both Electron IPC and Web API routes.

import { TerraformService, type CommandExecutor } from './terraform/index.js';
import { AnsibleService, type AnsiblePlaybookOptions } from './ansible/index.js';
import { ArgoCDClient, ArgoCDCliService } from './argocd/index.js';
import { JenkinsClient } from './jenkins/index.js';
import { CircleCIClient } from './circleci/index.js';
import { PrometheusClient } from './prometheus/index.js';
import { DockerService } from './docker/index.js';
import {
  toGitHubActions,
  toGitLabCI,
  toJenkinsfile,
  toCircleCIConfig,
  type PipelineDefinition,
} from './pipeline/index.js';

export interface DevOpsActionRequest {
  tool: 'terraform' | 'ansible' | 'argocd' | 'jenkins' | 'circleci' | 'prometheus' | 'docker' | 'pipeline';
  action: string;
  cwd?: string;
  params?: Record<string, unknown>;
}

/** Dispatch a DevOps tool action using the host-provided CommandExecutor. */
export async function executeDevOpsAction(
  executor: CommandExecutor,
  req: DevOpsActionRequest,
): Promise<unknown> {
  const cwd = req.cwd ?? process.cwd();
  const p = req.params ?? {};

  switch (req.tool) {
    case 'terraform': {
      const tf = new TerraformService(executor);
      if (req.action === 'init') return tf.init(cwd, p as { upgrade?: boolean; backendConfig?: string[] });
      if (req.action === 'validate') return tf.validate(cwd);
      if (req.action === 'plan') return tf.plan(cwd, p as { varFile?: string; vars?: Record<string, string>; out?: string; destroy?: boolean });
      if (req.action === 'apply') return tf.apply(cwd, p as { planFile?: string; varFile?: string; autoApprove?: boolean });
      if (req.action === 'destroy') return tf.destroy(cwd, p as { varFile?: string; autoApprove?: boolean });
      if (req.action === 'stateList') return tf.stateList(cwd);
      if (req.action === 'outputs') return tf.outputs(cwd);
      if (req.action === 'workspaceList') return tf.workspaceList(cwd);
      throw new Error(`Unknown terraform action: ${req.action}`);
    }

    case 'ansible': {
      const ansible = new AnsibleService(executor);
      if (req.action === 'runPlaybook') {
        return ansible.runPlaybook(cwd, String(p['playbook'] ?? 'site.yml'), p as AnsiblePlaybookOptions);
      }
      if (req.action === 'syntaxCheck') {
        return ansible.syntaxCheck(cwd, String(p['playbook'] ?? 'site.yml'), p['inventory'] as string | undefined);
      }
      if (req.action === 'listInventory') {
        return ansible.listInventory(cwd, p['inventory'] as string | undefined);
      }
      if (req.action === 'ping') {
        return ansible.ping(cwd, String(p['pattern'] ?? 'all'), p['inventory'] as string | undefined);
      }
      if (req.action === 'galaxyInstall') {
        return ansible.galaxyInstall(cwd, String(p['target'] ?? 'requirements.yml'), Boolean(p['isRequirementsFile']));
      }
      throw new Error(`Unknown ansible action: ${req.action}`);
    }

    case 'argocd': {
      if (p['serverUrl']) {
        const client = new ArgoCDClient({
          serverUrl: String(p['serverUrl']),
          ...(p['authToken'] !== undefined ? { authToken: String(p['authToken']) } : {}),
        });
        if (req.action === 'listApps') return client.listApplications();
        if (req.action === 'getApp') return client.getApplication(String(p['name']));
        if (req.action === 'syncApp') return client.syncApplication(String(p['name']), p as { revision?: string; prune?: boolean; dryRun?: boolean });
        if (req.action === 'rollbackApp') return client.rollbackApplication(String(p['name']), Number(p['id'] ?? 0));
      }
      const cli = new ArgoCDCliService(executor);
      if (req.action === 'listApps') return cli.listApps(cwd);
      if (req.action === 'syncApp') return cli.syncApp(cwd, String(p['name']), Boolean(p['prune']));
      if (req.action === 'diffApp') return cli.diffApp(cwd, String(p['name']));
      throw new Error(`Unknown argocd action: ${req.action}`);
    }

    case 'jenkins': {
      const jenkins = new JenkinsClient({
        baseUrl: String(p['baseUrl'] ?? 'http://localhost:8080'),
        ...(p['username'] !== undefined ? { username: String(p['username']) } : {}),
        ...(p['apiToken'] !== undefined ? { apiToken: String(p['apiToken']) } : {}),
      });
      if (req.action === 'listJobs') return jenkins.listJobs();
      if (req.action === 'getBuild') return jenkins.getBuild(String(p['jobName']), (p['buildNumber'] as number | 'lastBuild') ?? 'lastBuild');
      if (req.action === 'getConsoleText') return jenkins.getConsoleText(String(p['jobName']), (p['buildNumber'] as number | 'lastBuild') ?? 'lastBuild');
      if (req.action === 'triggerBuild') return jenkins.triggerBuild(String(p['jobName']), p['parameters'] as Record<string, string> | undefined);
      if (req.action === 'stopBuild') return jenkins.stopBuild(String(p['jobName']), Number(p['buildNumber']));
      throw new Error(`Unknown jenkins action: ${req.action}`);
    }

    case 'circleci': {
      const circle = new CircleCIClient({
        apiToken: String(p['apiToken'] ?? ''),
        ...(p['baseUrl'] !== undefined ? { baseUrl: String(p['baseUrl']) } : {}),
      });
      if (req.action === 'listPipelines') return circle.listPipelines(String(p['projectSlug']), p['branch'] as string | undefined);
      if (req.action === 'triggerPipeline') return circle.triggerPipeline(String(p['projectSlug']), p as { branch?: string; tag?: string; parameters?: Record<string, unknown> });
      if (req.action === 'getWorkflows') return circle.getPipelineWorkflows(String(p['pipelineId']));
      if (req.action === 'getJobs') return circle.getWorkflowJobs(String(p['workflowId']));
      if (req.action === 'cancelWorkflow') return circle.cancelWorkflow(String(p['workflowId']));
      if (req.action === 'rerunWorkflow') return circle.rerunWorkflow(String(p['workflowId']), Boolean(p['fromFailed']));
      throw new Error(`Unknown circleci action: ${req.action}`);
    }

    case 'prometheus': {
      const prom = new PrometheusClient({
        ...(p['baseUrl'] !== undefined ? { baseUrl: String(p['baseUrl']) } : {}),
        ...(p['bearerToken'] !== undefined ? { bearerToken: String(p['bearerToken']) } : {}),
      });
      if (req.action === 'healthy') return prom.isHealthy();
      if (req.action === 'ready') return prom.isReady();
      if (req.action === 'query') return prom.query(String(p['query']), p['time'] as string | undefined);
      if (req.action === 'queryRange') return prom.queryRange(String(p['query']), String(p['start']), String(p['end']), p['step'] as string | undefined);
      if (req.action === 'targets') return prom.getTargets();
      if (req.action === 'alerts') return prom.getAlerts();
      throw new Error(`Unknown prometheus action: ${req.action}`);
    }

    case 'docker': {
      const docker = new DockerService(executor);
      if (req.action === 'ps') return docker.listContainers(Boolean(p['all']));
      if (req.action === 'images') return docker.listImages();
      if (req.action === 'build') {
        const df = p['dockerfile'] as string | undefined;
        return docker.build(String(p['tag']), cwd, df ? { dockerfile: df } : {});
      }
      if (req.action === 'stop') return docker.stop(String(p['id']));
      if (req.action === 'logs') return docker.logs(String(p['id']), p['tail'] as number | undefined);
      throw new Error(`Unknown docker action: ${req.action}`);
    }

    case 'pipeline': {
      const def = p['pipeline'] as PipelineDefinition;
      if (req.action === 'toGitHubActions') return toGitHubActions(def);
      if (req.action === 'toGitLabCI') return toGitLabCI(def);
      if (req.action === 'toJenkinsfile') return toJenkinsfile(def);
      if (req.action === 'toCircleCI') return toCircleCIConfig(def);
      throw new Error(`Unknown pipeline action: ${req.action}`);
    }
  }
}
