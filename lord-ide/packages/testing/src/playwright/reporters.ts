// LORD IDE — Custom Playwright reporter
// Outputs test results in the format expected by the LORD IDE Test Runner panel

import type { Reporter, TestCase, TestResult, FullResult } from '@playwright/test/reporter';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import type { TestRunResult, TestFailure } from '@lord/core';

export class LordTestReporter implements Reporter {
  private results: Array<{ test: TestCase; result: TestResult }> = [];
  private outputPath: string;
  private startTime: number = Date.now();

  constructor(options?: { outputPath?: string }) {
    this.outputPath = options?.outputPath ?? 'test-results/lord-report.json';
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    this.results.push({ test, result });
  }

  onEnd(fullResult: FullResult): void {
    const passed = this.results.filter((r) => r.result.status === 'passed').length;
    const failed = this.results.filter((r) => r.result.status === 'failed').length;
    const skipped = this.results.filter((r) => r.result.status === 'skipped').length;
    const duration = Date.now() - this.startTime;

    const failures: TestFailure[] = this.results
      .filter((r) => r.result.status === 'failed')
      .map(({ test, result }) => {
        const failure: TestFailure = {
          testName: test.title,
          message: result.errors[0]?.message ?? 'Unknown error',
        };
        if (result.errors[0]?.stack) failure.stack = result.errors[0].stack;
        const screenshot = result.attachments.find((a) => a.name === 'screenshot')?.path;
        if (screenshot) failure.screenshot = screenshot;
        return failure;
      });

    const report: TestRunResult = {
      framework: 'playwright',
      passed,
      failed,
      skipped,
      duration,
      failures,
    };

    mkdirSync(join(this.outputPath, '..'), { recursive: true });
    writeFileSync(this.outputPath, JSON.stringify(report, null, 2));

    // Console summary
    const statusIcon = fullResult.status === 'passed' ? '✓' : '✗';
    console.log(`\n[LORD] Playwright: ${statusIcon} ${passed}/${passed + failed} passed (${duration}ms)`);
  }
}
