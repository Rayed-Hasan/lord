// LORD IDE — CircleCI Integration (@lord/devops)
// Native CircleCI API v2 client: pipelines, workflows, jobs, and triggers.

export interface CircleCIPipeline {
  id: string;
  number: number;
  state: string;
  created_at: string;
  vcs?: { branch?: string; revision?: string };
}

export interface CircleCIWorkflow {
  id: string;
  name: string;
  status: string;
  created_at: string;
  stopped_at?: string;
}

export interface CircleCIJob {
  id: string;
  name: string;
  status: string;
  job_number?: number;
  type: string;
}

export interface CircleCIClientOptions {
  apiToken: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/** CircleCI REST API v2 client. */
export class CircleCIClient {
  public readonly baseUrl: string;
  private readonly apiToken: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: CircleCIClientOptions) {
    this.baseUrl = (options.baseUrl ?? 'https://circleci.com/api/v2').replace(/\/+$/, '');
    this.apiToken = options.apiToken;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Circle-Token': this.apiToken,
        'Content-Type': 'application/json',
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`CircleCI ${init?.method ?? 'GET'} ${path} failed (${res.status}): ${body}`);
    }
    return (await res.json()) as T;
  }

  /** List recent pipelines for a project slug (e.g. `gh/org/repo`). */
  public async listPipelines(projectSlug: string, branch?: string): Promise<CircleCIPipeline[]> {
    const qs = branch ? `?branch=${encodeURIComponent(branch)}` : '';
    const data = await this.request<{ items?: CircleCIPipeline[] }>(
      `/project/${projectSlug}/pipeline${qs}`,
    );
    return data.items ?? [];
  }

  public async triggerPipeline(
    projectSlug: string,
    options: { branch?: string; tag?: string; parameters?: Record<string, unknown> } = {},
  ): Promise<CircleCIPipeline> {
    return this.request<CircleCIPipeline>(`/project/${projectSlug}/pipeline`, {
      method: 'POST',
      body: JSON.stringify(options),
    });
  }

  public async getPipelineWorkflows(pipelineId: string): Promise<CircleCIWorkflow[]> {
    const data = await this.request<{ items?: CircleCIWorkflow[] }>(
      `/pipeline/${encodeURIComponent(pipelineId)}/workflow`,
    );
    return data.items ?? [];
  }

  public async getWorkflowJobs(workflowId: string): Promise<CircleCIJob[]> {
    const data = await this.request<{ items?: CircleCIJob[] }>(
      `/workflow/${encodeURIComponent(workflowId)}/job`,
    );
    return data.items ?? [];
  }

  public async cancelWorkflow(workflowId: string): Promise<void> {
    await this.request(`/workflow/${encodeURIComponent(workflowId)}/cancel`, { method: 'POST' });
  }

  public async rerunWorkflow(workflowId: string, fromFailed = false): Promise<{ workflow_id: string }> {
    return this.request<{ workflow_id: string }>(
      `/workflow/${encodeURIComponent(workflowId)}/rerun`,
      {
        method: 'POST',
        body: JSON.stringify({ from_failed: fromFailed }),
      },
    );
  }
}
