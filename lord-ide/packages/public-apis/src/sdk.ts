// LORD IDE — Public API Registry v2: Typed SDK Generation (Phase 7.8)
// Turns any PublicAPI entry into a typed TypeScript SDK module: request/
// response types, auth helper, and a typed client class the agent can wire
// into user code directly.

import type { PublicAPI } from '@lord/core';

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, '') || 'Api';
}

function authKind(api: PublicAPI): 'none' | 'apiKey' | 'oauth' {
  if (api.auth === 'none') return 'none';
  if (api.auth === 'oauth') return 'oauth';
  return 'apiKey';
}

/** Generate a typed TypeScript SDK module for the given API. */
export function generateTypedSdk(api: PublicAPI): string {
  const name = safeName(api.name);
  const auth = authKind(api);
  const lines: string[] = [];

  lines.push(`// Auto-generated typed SDK for ${api.name}`);
  lines.push(`// ${api.description}`);
  lines.push(`// Source: ${api.link} (${api.category})`);
  lines.push('');
  lines.push(`export interface ${name}Options {`);
  if (auth === 'apiKey') {
    lines.push(`  /** API key for ${api.name} (${api.auth}) */`);
    lines.push(`  apiKey?: string;`);
  } else if (auth === 'oauth') {
    lines.push(`  /** Bearer token obtained via OAuth for ${api.name} */`);
    lines.push(`  accessToken?: string;`);
  }
  lines.push(`  /** Override the base URL (defaults to ${api.link}) */`);
  lines.push(`  baseUrl?: string;`);
  lines.push(`  fetch?: typeof fetch;`);
  lines.push(`}`);
  lines.push('');
  lines.push(`export interface ${name}Request {`);
  lines.push(`  /** Path appended to the base URL, e.g. \`/v1/users\` */`);
  lines.push(`  path: string;`);
  lines.push(`  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';`);
  lines.push(`  query?: Record<string, string | number | boolean | undefined>;`);
  lines.push(`  body?: unknown;`);
  lines.push(`  headers?: Record<string, string>;`);
  lines.push(`}`);
  lines.push('');
  lines.push(`export class ${name}Error extends Error {`);
  lines.push(`  constructor(public readonly status: number, message: string) {`);
  lines.push(`    super(\`\${status}: \${message}\`);`);
  lines.push(`    this.name = '${name}Error';`);
  lines.push(`  }`);
  lines.push(`}`);
  lines.push('');
  lines.push(`export class ${name}Client {`);
  lines.push(`  private readonly baseUrl: string;`);
  lines.push(`  private readonly options: ${name}Options;`);
  lines.push('');
  lines.push(`  constructor(options: ${name}Options = {}) {`);
  lines.push(`    this.options = options;`);
  lines.push(`    this.baseUrl = (options.baseUrl ?? '${api.link}').replace(/\\/+$/, '');`);
  lines.push(`  }`);
  lines.push('');
  lines.push(`  async request<T = unknown>(req: ${name}Request): Promise<T> {`);
  lines.push(`    const doFetch = this.options.fetch ?? fetch;`);
  lines.push(`    const url = new URL(\`\${this.baseUrl}\${req.path}\`);`);
  lines.push(`    for (const [key, value] of Object.entries(req.query ?? {})) {`);
  lines.push(`      if (value !== undefined) url.searchParams.set(key, String(value));`);
  lines.push(`    }`);
  lines.push(`    const headers: Record<string, string> = { Accept: 'application/json', ...req.headers };`);
  if (auth === 'apiKey') {
    lines.push(`    if (this.options.apiKey) headers['Authorization'] = \`Bearer \${this.options.apiKey}\`;`);
  } else if (auth === 'oauth') {
    lines.push(`    if (this.options.accessToken) headers['Authorization'] = \`Bearer \${this.options.accessToken}\`;`);
  }
  lines.push(`    if (req.body !== undefined) headers['Content-Type'] = 'application/json';`);
  lines.push('');
  lines.push(`    const res = await doFetch(url, {`);
  lines.push(`      method: req.method ?? 'GET',`);
  lines.push(`      headers,`);
  lines.push(`      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,`);
  lines.push(`    });`);
  lines.push(`    if (!res.ok) throw new ${name}Error(res.status, await res.text().catch(() => res.statusText));`);
  lines.push(`    const contentType = res.headers.get('content-type') ?? '';`);
  lines.push(`    return (contentType.includes('application/json')`);
  lines.push(`      ? await res.json()`);
  lines.push(`      : await res.text()) as T;`);
  lines.push(`  }`);
  lines.push(`}`);
  lines.push('');
  return lines.join('\n');
}

/** Generate a package.json snippet for installing the SDK's runtime deps. */
export function generateSdkPackageJson(api: PublicAPI): string {
  const name = safeName(api.name);
  return JSON.stringify(
    {
      name: `${name.toLowerCase()}-client`,
      version: '0.1.0',
      type: 'module',
      main: './client.ts',
      types: './client.ts',
      description: `Typed client for ${api.name} — ${api.category}`,
    },
    null,
    2,
  ) + '\n';
}
