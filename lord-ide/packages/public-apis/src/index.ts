// LORD IDE — @lord/public-apis
// Searchable registry of 1,800+ public APIs (dataset from the public-apis
// project, MIT) plus client-snippet generation for TypeScript, Python, cURL.

import type { PublicAPI } from '@lord/core';

import apisJson from './data/apis.json' with { type: 'json' };

export { generateTypedSdk, generateSdkPackageJson } from './sdk.js';

/** The full public-apis dataset shipped with LORD (1,800+ entries) */
export const PUBLIC_APIS: PublicAPI[] = apisJson as PublicAPI[];

export class PublicAPIRegistry {
  private apis: PublicAPI[];

  constructor(initialApis?: PublicAPI[]) {
    this.apis = initialApis ?? [...PUBLIC_APIS];
  }

  public getAll(): PublicAPI[] {
    return this.apis;
  }

  public get count(): number {
    return this.apis.length;
  }

  public search(query: string, category?: string): PublicAPI[] {
    const q = query.toLowerCase().trim();
    return this.apis.filter((api) => {
      const matchCat = !category || category === 'All' || api.category === category;
      const matchText =
        !q ||
        api.name.toLowerCase().includes(q) ||
        api.description.toLowerCase().includes(q) ||
        api.category.toLowerCase().includes(q);
      return matchCat && matchText;
    });
  }

  public getCategories(): string[] {
    const counts = new Map<string, number>();
    for (const a of this.apis) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
    return Array.from(counts.keys()).sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  }

  public getCategoryCounts(): Array<{ category: string; count: number }> {
    return this.getCategories().map((c) => ({
      category: c,
      count: this.apis.filter((a) => a.category === c).length,
    }));
  }

  public getByName(name: string): PublicAPI | undefined {
    return this.apis.find((a) => a.name.toLowerCase() === name.toLowerCase());
  }

  /** Write an integration-ready client snippet for any API */
  public generateClientSnippet(api: PublicAPI, language: 'typescript' | 'python' | 'curl'): string {
    const safeName = api.name.replace(/[^a-zA-Z0-9]/g, '') || 'ApiClient';
    switch (language) {
      case 'typescript':
        return `// LORD Generated Client for ${api.name}
// ${api.description}
export class ${safeName}Client {
  private baseUrl = '${api.link}';
  private apiKey?: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey;
  }

  async fetch(endpoint: string, params?: Record<string, string>): Promise<unknown> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers['Authorization'] = \`Bearer \${this.apiKey}\`;
    const url = new URL(\`\${this.baseUrl}/\${endpoint}\`);
    if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(\`\${res.status} \${res.statusText}\`);
    return res.json();
  }
}
`;
      case 'python':
        return `# LORD Generated Client for ${api.name}
# ${api.description}
import requests

class ${safeName}Client:
    def __init__(self, api_key: str | None = None):
        self.base_url = "${api.link}"
        self.api_key = api_key

    def fetch(self, endpoint: str, params: dict | None = None):
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        response = requests.get(f"{self.base_url}/{endpoint}", headers=headers, params=params)
        response.raise_for_status()
        return response.json()
`;
      case 'curl':
        return `# LORD Request Snippet for ${api.name}
# ${api.description}
curl -X GET "${api.link}" \\
  -H "Content-Type: application/json"${
    api.auth !== 'none' ? ' \\\n  -H "Authorization: Bearer YOUR_API_KEY"' : ''
  }
`;
    }
  }
}
