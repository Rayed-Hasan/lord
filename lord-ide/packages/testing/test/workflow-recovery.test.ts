import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, statSync, readFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildDevOpsGraph, getOrRefreshDevOpsGraph, analyzeGraphImpact } from '@lord/core';

describe('workflow recovery & multi-size project validation', () => {
  it('detects external file modifications via mtime comparison', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-conflict-'));
    try {
      const file = join(dir, 'server.js');
      writeFileSync(file, 'const v = 1;\n', 'utf8');
      const openStat = statSync(file);

      await new Promise((r) => setTimeout(r, 20));
      writeFileSync(file, 'const v = 2;\n', 'utf8');
      const currentStat = statSync(file);

      expect(Math.abs(currentStat.mtimeMs - openStat.mtimeMs)).toBeGreaterThan(0);
      expect(readFileSync(file, 'utf8')).toContain('v = 2');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('builds graph and recommendations across small and multi-module projects', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lord-multisize-'));
    try {
      for (let i = 0; i < 15; i++) {
        const svcDir = join(dir, `services/svc-${i}`);
        mkdirSync(svcDir, { recursive: true });
        writeFileSync(
          join(svcDir, 'index.ts'),
          `export const port${i} = process.env.SERVICE_${i}_PORT;\n`,
        );
      }
      writeFileSync(
        join(dir, 'docker-compose.yml'),
        'services:\n  api:\n    image: node:20\n    environment:\n      - SERVICE_0_PORT=3000\n',
      );

      const graph = await buildDevOpsGraph(dir);
      expect(graph.summary.filesScanned).toBeGreaterThanOrEqual(16);

      const cached = await getOrRefreshDevOpsGraph(dir);
      expect(cached.summary.filesScanned).toBeGreaterThanOrEqual(16);

      const impact = analyzeGraphImpact(graph, ['services/svc-0/index.ts']);
      expect(impact.impactedFiles.some((f) => f.file === 'docker-compose.yml')).toBe(true);
      expect(impact.recommendations.some((r) => r.toolId === 'docker.compose_config')).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
