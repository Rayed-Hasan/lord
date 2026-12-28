# Public API registry

`@lord/public-apis` contains a local API dataset, search/filter utilities, and client-snippet generation. The web app exposes registry search through `/api/apis`; the runtime also exposes `searchPublicApis()` for callers.

## Search and snippets

```ts
import { PublicAPIRegistry } from '@lord/public-apis';

const registry = new PublicAPIRegistry();
const matches = registry.search('weather');
const snippet = registry.generateClientSnippet(matches[0]!, 'typescript');
```

Supported snippet targets depend on the package implementation. Generated snippets are templates based on registry metadata and should be reviewed against the target API’s current documentation.

## Boundaries

The registry package and search route are implemented. The Research agent’s system prompt does not currently include an automatic registry tool call, and the CLI source does not expose the `lord apis` commands shown in older examples. Do not assume that every search result is live, current, or callable.

Dataset generation is handled by `scripts/generate-public-apis.mjs`; review the generated diff and upstream data source before updating the committed dataset.
