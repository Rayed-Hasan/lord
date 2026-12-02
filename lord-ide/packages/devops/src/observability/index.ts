// LORD IDE — Logs & Distributed Traces (@lord/devops)
// Native Loki (LogQL), Grafana, and OpenTelemetry / Tempo / Jaeger trace clients.

export interface LokiStreamResult {
  stream: Record<string, string>;
  values: Array<[string, string]>;
}

export interface GrafanaDashboardSummary {
  uid: string;
  title: string;
  url: string;
  folderTitle?: string;
}

export interface OtelTraceSummary {
  traceID: string;
  rootServiceName?: string;
  rootTraceName?: string;
  durationMs?: number;
  startTimeUnixNano?: string;
}

/** Grafana Loki HTTP API v1 client (LogQL). */
export class LokiClient {
  public readonly baseUrl: string;
  private readonly bearerToken: string | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(options: { baseUrl?: string; bearerToken?: string; fetchImpl?: typeof fetch } = {}) {
    this.baseUrl = (options.baseUrl ?? 'http://localhost:3100').replace(/\/+$/, '');
    this.bearerToken = options.bearerToken;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = {};
    if (this.bearerToken) h['Authorization'] = `Bearer ${this.bearerToken}`;
    return h;
  }

  public async queryRange(
    logql: string,
    options: { start?: string; end?: string; limit?: number } = {},
  ): Promise<LokiStreamResult[]> {
    const params = new URLSearchParams({ query: logql, limit: String(options.limit ?? 100) });
    if (options.start) params.set('start', options.start);
    if (options.end) params.set('end', options.end);
    const res = await this.fetchImpl(`${this.baseUrl}/loki/api/v1/query_range?${params.toString()}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`Loki query_range failed (${res.status})`);
    const json = (await res.json()) as { data?: { result?: LokiStreamResult[] } };
    return json.data?.result ?? [];
  }

  public async labels(): Promise<string[]> {
    const res = await this.fetchImpl(`${this.baseUrl}/loki/api/v1/labels`, { headers: this.headers() });
    if (!res.ok) throw new Error(`Loki labels failed (${res.status})`);
    const json = (await res.json()) as { data?: string[] };
    return json.data ?? [];
  }
}

/** Grafana HTTP API client. */
export class GrafanaClient {
  public readonly baseUrl: string;
  private readonly apiKey: string | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(options: { baseUrl?: string; apiKey?: string; fetchImpl?: typeof fetch } = {}) {
    this.baseUrl = (options.baseUrl ?? 'http://localhost:3000').replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = {};
    if (this.apiKey) h['Authorization'] = `Bearer ${this.apiKey}`;
    return h;
  }

  public async health(): Promise<Record<string, unknown>> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/health`, { headers: this.headers() });
    if (!res.ok) throw new Error(`Grafana health failed (${res.status})`);
    return (await res.json()) as Record<string, unknown>;
  }

  public async listDashboards(query = ''): Promise<GrafanaDashboardSummary[]> {
    const qs = query ? `?type=dash-db&query=${encodeURIComponent(query)}` : '?type=dash-db';
    const res = await this.fetchImpl(`${this.baseUrl}/api/search${qs}`, { headers: this.headers() });
    if (!res.ok) throw new Error(`Grafana search failed (${res.status})`);
    return (await res.json()) as GrafanaDashboardSummary[];
  }
}

/** OpenTelemetry / Grafana Tempo / Jaeger HTTP trace query client. */
export class OtelTraceClient {
  public readonly baseUrl: string;
  private readonly bearerToken: string | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(options: { baseUrl?: string; bearerToken?: string; fetchImpl?: typeof fetch } = {}) {
    this.baseUrl = (options.baseUrl ?? 'http://localhost:3200').replace(/\/+$/, '');
    this.bearerToken = options.bearerToken;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = {};
    if (this.bearerToken) h['Authorization'] = `Bearer ${this.bearerToken}`;
    return h;
  }

  public async searchTraces(query?: string, limit = 20): Promise<OtelTraceSummary[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (query) params.set('q', query);
    const res = await this.fetchImpl(`${this.baseUrl}/api/search?${params.toString()}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`OTel searchTraces failed (${res.status})`);
    const json = (await res.json()) as { traces?: OtelTraceSummary[] };
    return json.traces ?? [];
  }

  public async getTrace(traceId: string): Promise<Record<string, unknown>> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/traces/${encodeURIComponent(traceId)}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`OTel getTrace failed (${res.status})`);
    return (await res.json()) as Record<string, unknown>;
  }
}
