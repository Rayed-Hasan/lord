// LORD IDE — Test Runner
// Unified test runner that surfaces Playwright + Testcontainers results
// to the LORD IDE Test Runner panel

import { lordBus, EVENTS, generateId } from '@lord/core';
import type { TestRunResult } from '@lord/core';
import { execa } from 'execa';

export interface TestRunOptions {
  type: 'playwright' | 'vitest' | 'jest' | 'mocha';
  cwd?: string;
  pattern?: string;
  headed?: boolean;
  project?: string;
  env?: Record<string, string>;
}

export interface TestRunHandle {
  id: string;
  cancel: () => void;
}

export class LordTestRunner {
  private activeRuns = new Map<string, AbortController>();

  /** Run tests and stream results to the IDE panel */
  async run(
    options: TestRunOptions,
    onOutput?: (line: string) => void,
  ): Promise<TestRunResult> {
    const runId = generateId();
    const ac = new AbortController();
    this.activeRuns.set(runId, ac);

    void lordBus.emit(EVENTS.TEST_RUN_START, { runId, type: options.type });

    const startTime = Date.now();
    let passed = 0, failed = 0, skipped = 0;
    const failures: TestRunResult['failures'] = [];

    try {
      const { command, args } = this.buildCommand(options);

      const proc = execa(command, args, {
        cwd: options.cwd ?? process.cwd(),
        env: { ...process.env as Record<string, string>, ...(options.env ?? {}) },
        all: true,
        reject: false,
        signal: ac.signal,
      });

      proc.all?.on('data', (chunk: Buffer) => {
        const line = chunk.toString();
        onOutput?.(line);

        // Parse basic pass/fail counts from output
        const passMatch = /(\d+) passed/.exec(line);
        const failMatch = /(\d+) failed/.exec(line);
        const skipMatch = /(\d+) skipped/.exec(line);

        if (passMatch?.[1]) passed = parseInt(passMatch[1], 10);
        if (failMatch?.[1]) failed = parseInt(failMatch[1], 10);
        if (skipMatch?.[1]) skipped = parseInt(skipMatch[1], 10);
      });

      await proc;
    } catch (err) {
      if ((err as { name?: string }).name !== 'AbortError') {
        failures.push({
          testName: 'Test runner',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      this.activeRuns.delete(runId);
    }

    const result: TestRunResult = {
      framework: options.type === 'playwright' ? 'playwright' : options.type as 'vitest' | 'jest' | 'mocha',
      passed,
      failed,
      skipped,
      duration: Date.now() - startTime,
      failures,
    };

    void lordBus.emit(EVENTS.TEST_RUN_END, { runId, result });
    return result;
  }

  /** Cancel a running test suite */
  cancel(runId: string): void {
    this.activeRuns.get(runId)?.abort();
    this.activeRuns.delete(runId);
  }

  /** Cancel all active runs */
  cancelAll(): void {
    for (const [, ac] of this.activeRuns) ac.abort();
    this.activeRuns.clear();
  }

  private buildCommand(options: TestRunOptions): { command: string; args: string[] } {
    switch (options.type) {
      case 'playwright':
        return {
          command: 'npx',
          args: [
            'playwright', 'test',
            ...(options.pattern ? [options.pattern] : []),
            ...(options.headed ? ['--headed'] : []),
            ...(options.project ? ['--project', options.project] : []),
            '--reporter=list',
          ],
        };
      case 'vitest':
        return {
          command: 'npx',
          args: ['vitest', 'run', ...(options.pattern ? [options.pattern] : [])],
        };
      case 'jest':
        return {
          command: 'npx',
          args: ['jest', '--ci', ...(options.pattern ? [options.pattern] : [])],
        };
      case 'mocha':
        return {
          command: 'npx',
          args: ['mocha', ...(options.pattern ? [options.pattern] : ['test/**/*.spec.js'])],
        };
    }
  }
}
