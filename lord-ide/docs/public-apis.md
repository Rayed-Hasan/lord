# The Public API Registry

LORD embeds the full [public-apis](https://github.com/public-apis/public-apis)
dataset: **1,808 APIs across 52 categories**, searchable from the IDE, the
CLI and the Research Agent.

## Using it

**In the IDE:** open the API panel (Globe icon in the activity bar). Search,
filter by category, and click an entry to generate client code.

**From the CLI:**
```bash
lord apis weather
lord apis "currency exchange"
lord apis --category Finance
```

**From the Research Agent:** ask "find me a free geocoding API" — the agent
searches the registry, compares options, and generates integration code.

## Generating client code

The registry emits ready-to-paste clients for any API:

```ts
import { PublicAPIRegistry } from '@lord/public-apis';

const registry = new PublicAPIRegistry();
const [api] = registry.search('openweather');

registry.generateClientSnippet(api, 'typescript'); // typed fetch client
registry.generateClientSnippet(api, 'python');     // requests client
registry.generateClientSnippet(api, 'curl');       // one-liner (auth-aware)
```

Auth handling is automatic: snippets include `Authorization` headers only
when the API actually needs a key.

## Updating the dataset

The dataset is generated from the canonical public-apis README:

```bash
node scripts/generate-public-apis.mjs
```

Writes `packages/public-apis/src/data/apis.json` (name, description, auth,
HTTPS, CORS, link, category per entry). Re-run it whenever upstream changes;
the file is committed so builds never depend on the network.
