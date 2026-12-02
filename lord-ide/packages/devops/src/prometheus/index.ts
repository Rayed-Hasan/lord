// LORD IDE — Prometheus Integration (@lord/devops)
// Native Prometheus HTTP API v1 client: PromQL instant/range queries, targets, alerts, and health.

export interface PrometheusSample {
  metric: Record<string, string>;
  value?: [number, string];
  values?: Array<[number, string]>;
}

export interface PrometheusQueryResult {
  resultType: 'vector' | 'matrix' | 'scalar' | 'string';
  result: PrometheusSample[];
}

export interface PrometheusTarget {
  scrapePool: string;
  scrapeUrl: string;
  health: 'up' | 'down' | 'unknown' | string;
  lastError: string;
  labels: Record<string, string>;
}

export interface PrometheusAlert {
  labels: Record<string, string>;
  annotations: Record<string, string>;
  state: 'firing' | 'pending' | 'inactive' | string;
  activeAt?: string;
  value?: string;
}

export interface PrometheusClientOptions {
  baseUrl?: string;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}

/** Prometheus HTTP v1 API client. */
export class PrometheusClient {
  public readonly baseUrl: string;
  private readonly bearerToken: string | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(options: PrometheusClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? 'http://localhost:9090').replace(/\/+$/, '');
    this.bearerToken = options.bearerToken;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    const headers: Record<string, string> = {};
    if (this.bearerToken) headers['Authorization'] = `Bearer ${this.bearerToken}`;
    const res = await this.fetchImpl(`${this.baseUrl}${path}${qs}`, { headers });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Prometheus GET ${path} failed (${res.status}): ${body}`);
    }
    const json = (await res.json()) as { status: string; data?: T; error?: string };
    if (json.status !== 'success') {
      throw new Error(json.error ?? `Prometheus API error on ${path}`);
    }
    return json.data as T;
  }

  public async isHealthy(): Promise<boolean> {
    const res = await this.fetchImpl(`${this.baseUrl}/-/healthy`);
    return res.ok;
  }

  public async isReady(): Promise<boolean> {
    const res = await this.fetchImpl(`${this.baseUrl}/-/ready`);
    return res.ok;
  }

  /** Instant PromQL query (`GET /api/v1/query`). */
  public async query(promql: string, time?: string): Promise<PrometheusQueryResult> {
    const params: Record<string, string> = { query: promql };
    if (time) params['time'] = time;
    return this.get<PrometheusQueryResult>('/api/v1/query', params);
  }

  /** Range PromQL query (`GET /api/v1/query_range`). */
  public async queryRange(
    promql: string,
    start: string,
    end: string,
    step = '60s',
  ): Promise<PrometheusQueryResult> {
    return this.get<PrometheusQueryResult>('/api/v1/query_range', {
      query: promql,
      start,
      end,
      step,
    });
  }

  /** Active scrape targets (`GET /api/v1/targets`). */
  public async getTargets(): Promise<PrometheusTarget[]> {
    const data = await this.get<{ activeTargets?: PrometheusTarget[] }>('/api/v1/targets');
    return data.activeTargets ?? [];
  }

  /** Active alerts (`GET /api/v1/alerts`). */
  public async getAlerts(): Promise<PrometheusAlert[]> {
    const data = await this.get<{ alerts?: PrometheusAlert[] }>('/api/v1/alerts');
    return data.alerts ?? [];
  }
}
