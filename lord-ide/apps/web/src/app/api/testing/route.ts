// LORD IDE Web — Testing Fortress API
// POST /api/testing — run Playwright, Selenium, or Testcontainers suites / Grid checks

import {
  PlaywrightRunner,
  runDotnetContainerTest,
  runSeleniumSuite,
  SeleniumGridClient,
  TestcontainersRunner,
} from '@lord/testing';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      framework: 'playwright' | 'selenium' | 'testcontainers';
      cwd?: string;
      action?: string;
      options?: Record<string, unknown>;
    };
    const cwd = body.cwd ?? process.cwd();
    const opts = body.options ?? {};

    if (body.framework === 'selenium') {
      if (body.action === 'gridStatus') {
        const client = new SeleniumGridClient(opts['gridUrl'] as string | undefined);
        return Response.json({ ok: true, result: await client.getStatus() });
      }
      return Response.json({ ok: true, result: await runSeleniumSuite(cwd, opts) });
    }
    if (body.framework === 'playwright') {
      const target = (opts['target'] as string | undefined) ?? cwd;
      return Response.json({ ok: true, result: await new PlaywrightRunner().runTest(target, opts) });
    }
    if (body.framework === 'testcontainers') {
      const target = (opts['target'] as string | undefined) ?? cwd;
      if (opts['runtime'] === 'dotnet' || /\.(csproj|sln)$/i.test(target)) {
        return Response.json({
          ok: true,
          result: await runDotnetContainerTest(target, { cwd, ...opts }),
        });
      }
      return Response.json({
        ok: true,
        result: await new TestcontainersRunner().runNodeContainerTest(target, { cwd, ...opts }),
      });
    }

    return Response.json({ ok: false, error: `Unsupported framework: ${String(body.framework)}` }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
