'use client';

import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  computeSparklineBins,
  createDefaultDataScienceLayout,
  queryDataViewerRows,
} from '@lord/ui';

const SAMPLE_ROWS = [
  { service: 'api-gateway', p95Ms: 24, status: 'healthy' },
  { service: 'auth-worker', p95Ms: 11, status: 'healthy' },
  { service: 'indexer-rust', p95Ms: 7, status: 'healthy' },
  { service: 'ml-pipeline', p95Ms: 88, status: 'degraded' },
];

export function DataSciencePanel() {
  const [tab, setTab] = useState<'viewer' | 'environment' | 'plots'>('viewer');
  const [filterQuery, setFilterQuery] = useState('');
  const [sortAsc, setSortAsc] = useState(true);
  const layout = useMemo(() => createDefaultDataScienceLayout(), []);

  const rows = useMemo(
    () =>
      queryDataViewerRows({
        name: 'telemetry_metrics',
        columns: [],
        rows: SAMPLE_ROWS,
        filterQuery,
        sortBy: { column: 'p95Ms', direction: sortAsc ? 'asc' : 'desc' },
      }),
    [filterQuery, sortAsc],
  );

  const bins = useMemo(() => computeSparklineBins(SAMPLE_ROWS.map((r) => r.p95Ms), 5), []);

  return (
    <div className="p-3 flex flex-col gap-3 text-ui-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-foreground font-medium">
          <BarChart3 size={14} className="text-brand" />
          <span>Data Science Suite</span>
        </div>
        <span className="text-ui-xs text-foreground-subtle">{Math.round(layout.leftRatio * 100)}% split</span>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {(['viewer', 'environment', 'plots'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-2 py-1 rounded-md text-ui-xs capitalize border ${
              tab === t
                ? 'bg-brand/15 border-brand text-brand font-medium'
                : 'bg-surface border-border text-foreground-subtle hover:text-foreground'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'viewer' && (
        <>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter rows..."
              className="flex-1 bg-input border border-input-border rounded-md px-2 py-1 text-ui-xs text-foreground outline-none"
            />
            <button
              onClick={() => setSortAsc((v) => !v)}
              className="px-2 py-1 rounded-md bg-surface border border-border text-ui-xs text-foreground"
            >
              p95 {sortAsc ? '↑' : '↓'}
            </button>
          </div>

          <div className="flex items-end gap-1 h-8 px-2 py-1 bg-background border border-border rounded-md">
            {bins.map((b, i) => (
              <div
                key={i}
                style={{ height: `${Math.max(15, b * 100)}%` }}
                className="flex-1 bg-brand/70 rounded-t-sm"
                title={`Bin ${i + 1}: ${b}`}
              />
            ))}
          </div>

          <div className="border border-border rounded-md overflow-hidden">
            {rows.map((r, i) => (
              <div key={i} className="flex items-center justify-between px-2 py-1 border-b border-border last:border-b-0 text-ui-xs">
                <span className="text-foreground">{String(r['service'])}</span>
                <span className="text-foreground-subtle font-mono">{String(r['p95Ms'])}ms</span>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'environment' && (
        <div className="flex flex-col gap-1.5 text-ui-xs">
          <div className="flex justify-between px-2 py-1 bg-background border border-border rounded">
            <span className="text-foreground font-mono">df_metrics</span>
            <span className="text-foreground-subtle">DataFrame (4, 3) · Python</span>
          </div>
          <div className="flex justify-between px-2 py-1 bg-background border border-border rounded">
            <span className="text-foreground font-mono">model_weights</span>
            <span className="text-foreground-subtle">Tensor [4096] · Python</span>
          </div>
        </div>
      )}

      {tab === 'plots' && (
        <div className="p-3 bg-background border border-border rounded-md text-ui-xs text-foreground-subtle text-center">
          Inline matplotlib / seaborn / ggplot2 plots render here during notebook & REPL runs.
        </div>
      )}
    </div>
  );
}
