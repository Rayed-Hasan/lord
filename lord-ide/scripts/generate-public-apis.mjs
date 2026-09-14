// LORD IDE — generate-public-apis.mjs
// Fetches the canonical public-apis dataset (public-apis/public-apis README,
// which is where the full 1400+ API table lives) and converts it into a JSON
// dataset consumed by @lord/public-apis.
//
// Run: node scripts/generate-public-apis.mjs

import { writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '../packages/public-apis/src/data/apis.json');
const SOURCES = [
  'https://raw.githubusercontent.com/public-apis/public-apis/master/README.md',
  'https://raw.githubusercontent.com/public-apis/public-apis/main/README.md',
];

function fetchReadme() {
  // Node 18+ has global fetch
  for (const url of SOURCES) {
    try {
      // sync-style: use spawn? keep it simple with await at top level
      return url;
    } catch { /* next */ }
  }
  return SOURCES[0];
}

function parseAuth(raw) {
  const v = raw.trim().toLowerCase();
  if (v.includes('apikey')) return 'apiKey';
  if (v.includes('oauth')) return 'oauth';
  if (v === 'no' || v === '') return 'none';
  // X-Mashape-Key, User-Agent etc. still function as API keys in practice
  return 'apiKey';
}

function parseRow(line) {
  const cells = line.split('|').map((c) => c.trim());
  // [ '', api, description, auth, https, cors, '' ]
  const api = cells[1] ?? '';
  const description = cells[2] ?? '';
  const auth = cells[3] ?? 'No';
  const https = cells[4] ?? 'Yes';
  const cors = cells[5] ?? 'Unknown';
  if (!api) return null;

  const linkMatch = api.match(/\[([^\]]+)\]\(([^)]+)\)/);
  if (!linkMatch) return null;
  const name = linkMatch[1].trim();
  const link = linkMatch[2].trim();
  if (!/^https?:\/\//.test(link)) return null;

  return {
    name,
    description: description.replace(/\*\*/g, '').trim(),
    auth: parseAuth(auth),
    https: https.toLowerCase() === 'yes',
    cors: cors.toLowerCase() === 'yes' ? 'yes' : cors.toLowerCase() === 'no' ? 'no' : 'unknown',
    link,
  };
}

async function main() {
  const url = fetchReadme();
  console.log(`[LORD] Fetching public-apis dataset from ${url} ...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
  const markdown = await res.text();

  const apis = [];
  let currentCategory = 'Other';

  for (const line of markdown.split('\n')) {
    // Category headings look like: "### Animals", "### **Animals**" (h3), or "## Animals"
    const h = line.match(/^#{2,3} (?:\*\*)?([^*]+?)(?:\*\*)?\s*$/);
    if (h && !/^contributing|^license|^index|^welcome|^table of contents|^learn more|^try public apis|^api\s?layer|^apis covered|^building this/i.test(h[1].trim())) {
      currentCategory = h[1].trim();
      continue;
    }
    if (!line.startsWith('|')) continue;
    if (/-{3,}/.test(line)) continue; // separator row
    const parsed = parseRow(line);
    if (parsed) apis.push({ ...parsed, category: currentCategory });
  }

  // Dedupe by name+link
  const seen = new Set();
  const deduped = apis.filter((a) => {
    const key = `${a.name}|${a.link}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(deduped, null, 0), 'utf-8');
  console.log(`[LORD] Wrote ${deduped.length} APIs across ${new Set(deduped.map((a) => a.category)).size} categories to ${pathRelative(OUT)}`);
}

function pathRelative(p) {
  return p.slice(p.indexOf('packages'));
}

main().catch((err) => {
  console.error('[LORD] Failed to generate public APIs dataset:', err.message);
  process.exit(1);
});
