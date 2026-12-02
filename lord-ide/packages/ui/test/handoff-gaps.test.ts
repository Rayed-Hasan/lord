import { describe, expect, it } from 'vitest';
import {
  computeSparklineBins,
  createDefaultDataScienceLayout,
  extractOutlineSymbols,
  filterOutlineSymbols,
  queryDataViewerRows,
} from '../src/index.js';

describe('Phase 1.8 Outline & Phase 4 Data Science UI models', () => {
  it('extracts and filters TypeScript, Python, and Rust symbols', () => {
    const ts = `export class AppEngine {\n}\nexport async function boot() {}\nexport interface Config {}`;
    const syms = extractOutlineSymbols(ts, 'ts');
    expect(syms.map((s) => `${s.kind}:${s.name}`)).toEqual([
      'class:AppEngine',
      'function:boot',
      'interface:Config',
    ]);
    expect(filterOutlineSymbols(syms, 'boot')).toHaveLength(1);

    const py = `class Model:\n    pass\nasync def train():\n    pass`;
    expect(extractOutlineSymbols(py, 'python').map((s) => s.name)).toEqual(['Model', 'train']);

    const rs = `pub struct Buffer {}\npub async fn render() {}`;
    expect(extractOutlineSymbols(rs, 'rust').map((s) => s.name)).toEqual(['Buffer', 'render']);
  });

  it('computes sparkline bins, filters/sorts DataViewer rows, and builds 4-pane layout', () => {
    expect(createDefaultDataScienceLayout().activeRightTopTab).toBe('environment');
    const bins = computeSparklineBins([1, 2, 3, 10], 4);
    expect(bins).toHaveLength(4);
    expect(Math.max(...bins)).toBe(1);

    const rows = queryDataViewerRows({
      name: 'metrics',
      columns: [],
      rows: [
        { service: 'api', latency: 42 },
        { service: 'auth', latency: 12 },
        { service: 'worker', latency: 90 },
      ],
      filterQuery: 'a',
      sortBy: { column: 'latency', direction: 'asc' },
    });
    expect(rows.map((r) => r['service'])).toEqual(['auth', 'api']);
  });
});
