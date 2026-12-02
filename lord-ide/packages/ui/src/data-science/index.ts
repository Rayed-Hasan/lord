// LORD IDE — Data Science Suite UI Models (Phase 4)
// RStudio-inspired 4-pane layout, Data Viewer with sparkline bins,
// Environment/Variable Explorer, Inline Plot Viewer, and Database Browser.

export type DataSciencePaneId = 'editor' | 'console' | 'environment' | 'viewer';

export interface DataSciencePaneLayout {
  leftRatio: number;
  topRatio: number;
  activeRightTopTab: 'environment' | 'history' | 'connections';
  activeRightBottomTab: 'viewer' | 'plots' | 'files' | 'packages';
}

export function createDefaultDataScienceLayout(): DataSciencePaneLayout {
  return {
    leftRatio: 0.55,
    topRatio: 0.55,
    activeRightTopTab: 'environment',
    activeRightBottomTab: 'plots',
  };
}

export interface DataFrameColumn {
  name: string;
  dtype: 'number' | 'string' | 'boolean' | 'date' | 'unknown';
  nullCount: number;
  sparklineBins?: number[];
}

export interface DataViewerState {
  name: string;
  columns: DataFrameColumn[];
  rows: Array<Record<string, unknown>>;
  sortBy?: { column: string; direction: 'asc' | 'desc' };
  filterQuery?: string;
}

/** Compute normalized sparkline histogram bins (0..1) for numeric values. */
export function computeSparklineBins(values: number[], binCount = 8): number[] {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0 || binCount <= 0) return [];
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const bins = new Array<number>(binCount).fill(0);
  if (min === max) {
    bins[0] = 1;
    return bins;
  }
  const span = max - min;
  for (const v of finite) {
    const idx = Math.min(binCount - 1, Math.floor(((v - min) / span) * binCount));
    bins[idx] = (bins[idx] ?? 0) + 1;
  }
  const peak = Math.max(...bins, 1);
  return bins.map((c) => Number((c / peak).toFixed(3)));
}

/** Filter and sort rows in the Interactive Data Viewer. */
export function queryDataViewerRows(state: DataViewerState): Array<Record<string, unknown>> {
  let rows = [...state.rows];
  const q = state.filterQuery?.trim().toLowerCase();
  if (q) {
    rows = rows.filter((row) =>
      Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(q)),
    );
  }
  if (state.sortBy) {
    const { column, direction } = state.sortBy;
    const mul = direction === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const av = a[column];
      const bv = b[column];
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * mul;
      return String(av ?? '').localeCompare(String(bv ?? '')) * mul;
    });
  }
  return rows;
}

export interface EnvironmentVariable {
  name: string;
  type: string;
  valuePreview: string;
  shape?: string;
  sizeBytes?: number;
  language: 'python' | 'r' | 'node';
}

export interface InlinePlotEntry {
  id: string;
  title: string;
  mimeType: 'image/png' | 'image/svg+xml';
  dataBase64OrSvg: string;
  createdAt: number;
  sourceCellId?: string;
}

export interface DatabaseSchemaNode {
  schema: string;
  tables: Array<{ name: string; columns: Array<{ name: string; type: string; nullable: boolean }> }>;
}
