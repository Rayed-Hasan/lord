// LORD IDE — Public API search and filtering utilities

import type { PublicAPI } from '@lord/core';

export interface APISearchFilters {
  query?: string;
  category?: string;
  auth?: 'apiKey' | 'oauth' | 'none' | 'any';
  https?: boolean;
  cors?: boolean;
}

/** Filter and search a list of APIs */
export function filterAPIs(apis: PublicAPI[], filters: APISearchFilters): PublicAPI[] {
  let result = apis;

  if (filters.query) {
    const q = filters.query.toLowerCase();
    result = result.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q),
    );
  }

  if (filters.category && filters.category !== 'All') {
    result = result.filter((a) => a.category === filters.category);
  }

  if (filters.auth && filters.auth !== 'any') {
    result = result.filter((a) => a.auth === filters.auth);
  }

  if (filters.https === true) {
    result = result.filter((a) => a.https);
  }

  if (filters.cors === true) {
    result = result.filter((a) => a.cors === 'yes');
  }

  return result;
}

/** Sort APIs by relevance to a query */
export function sortByRelevance(apis: PublicAPI[], query: string): PublicAPI[] {
  if (!query) return apis;

  const q = query.toLowerCase();
  return [...apis].sort((a, b) => {
    const aNameMatch = a.name.toLowerCase().startsWith(q) ? 2 : 0;
    const bNameMatch = b.name.toLowerCase().startsWith(q) ? 2 : 0;
    const aDescMatch = a.description.toLowerCase().includes(q) ? 1 : 0;
    const bDescMatch = b.description.toLowerCase().includes(q) ? 1 : 0;
    return bNameMatch + bDescMatch - (aNameMatch + aDescMatch);
  });
}

/** Generate code snippet to call an API using fetch */
export function generateFetchSnippet(api: PublicAPI, language: 'ts' | 'js' | 'python' = 'ts'): string {
  switch (language) {
    case 'ts':
    case 'js': {
      const authComment = api.auth === 'apiKey'
        ? `\n  headers: { Authorization: 'Bearer YOUR_API_KEY' },`
        : '';
      return `const response = await fetch('${api.link}', {${authComment}
});
const data = await response.json();
console.log(data);`;
    }
    case 'python': {
      const authComment = api.auth === 'apiKey'
        ? '\n    headers={"Authorization": "Bearer YOUR_API_KEY"},'
        : '';
      return `import requests

response = requests.get("${api.link}",${authComment}
)
data = response.json()
print(data)`;
    }
  }
}
