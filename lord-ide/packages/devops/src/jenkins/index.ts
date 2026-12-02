// LORD IDE — Jenkins Integration (@lord/devops)
// Native Jenkins REST API client with Basic Auth + CSRF crumb support.

export interface JenkinsJobSummary {
  name: string;
  url: string;
  color: string;
  buildable: boolean;
}

export interface JenkinsBuildInfo {
  number: number;
  url: string;
  result: 'SUCCESS' | 'FAILURE' | 'UNSTABLE' | 'ABORTED' | null;
  building: boolean;
  duration: number;
  timestamp: number;
}

export interface JenkinsClientOptions {
  baseUrl: string;
  username?: string;
  apiToken?: string;
  fetchImpl?: typeof fetch;
}

/** Jenkins REST API client. */
export class JenkinsClient {
  public readonly baseUrl: string;
  private readonly authHeader: string | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(options: JenkinsClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch;
    if (options.username && options.apiToken !== undefined) {
      this.authHeader = `Basic ${Buffer.from(`${options.username}:${options.apiToken}`).toString('base64')}`;
    }
  }

  private baseHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};
    if (this.authHeader) headers['Authorization'] = this.authHeader;
    return headers;
  }

  private async getCrumb(): Promise<{ field: string; value: string } | null> {
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/crumbIssuer/api/json`, {
        headers: this.baseHeaders(),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { crumbRequestField?: string; crumb?: string };
      if (data.crumbRequestField && data.crumb) {
        return { field: data.crumbRequestField, value: data.crumb };
      }
      return null;
    } catch {
      return null;
    }
  }

  private async getJson<T>(path: string): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, { headers: this.baseHeaders() });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Jenkins GET ${path} failed (${res.status}): ${body}`);
    }
    return (await res.json()) as T;
  }

  public async listJobs(): Promise<JenkinsJobSummary[]> {
    const data = await this.getJson<{ jobs?: JenkinsJobSummary[] }>(
      '/api/json?tree=jobs[name,url,color,buildable]',
    );
    return data.jobs ?? [];
  }

  public async getBuild(jobName: string, buildNumber: number | 'lastBuild' = 'lastBuild'): Promise<JenkinsBuildInfo> {
    return this.getJson<JenkinsBuildInfo>(
      `/job/${encodeURIComponent(jobName)}/${buildNumber}/api/json`,
    );
  }

  public async getConsoleText(jobName: string, buildNumber: number | 'lastBuild' = 'lastBuild'): Promise<string> {
    const res = await this.fetchImpl(
      `${this.baseUrl}/job/${encodeURIComponent(jobName)}/${buildNumber}/consoleText`,
      { headers: this.baseHeaders() },
    );
    if (!res.ok) {
      throw new Error(`Jenkins consoleText failed (${res.status})`);
    }
    return res.text();
  }

  public async triggerBuild(
    jobName: string,
    parameters?: Record<string, string>,
  ): Promise<{ queued: boolean; location?: string }> {
    const headers = this.baseHeaders();
    const crumb = await this.getCrumb();
    if (crumb) headers[crumb.field] = crumb.value;

    const encodedJob = encodeURIComponent(jobName);
    const hasParams = parameters && Object.keys(parameters).length > 0;
    const url = hasParams
      ? `${this.baseUrl}/job/${encodedJob}/buildWithParameters?${new URLSearchParams(parameters).toString()}`
      : `${this.baseUrl}/job/${encodedJob}/build`;

    const res = await this.fetchImpl(url, { method: 'POST', headers });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Jenkins triggerBuild failed (${res.status}): ${body}`);
    }
    const location = res.headers.get('location') ?? undefined;
    return { queued: true, ...(location !== undefined ? { location } : {}) };
  }

  public async stopBuild(jobName: string, buildNumber: number): Promise<void> {
    const headers = this.baseHeaders();
    const crumb = await this.getCrumb();
    if (crumb) headers[crumb.field] = crumb.value;
    const res = await this.fetchImpl(
      `${this.baseUrl}/job/${encodeURIComponent(jobName)}/${buildNumber}/stop`,
      { method: 'POST', headers },
    );
    if (!res.ok) {
      throw new Error(`Jenkins stopBuild failed (${res.status})`);
    }
  }
}
