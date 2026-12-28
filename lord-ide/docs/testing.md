# Testing

`@lord/testing` contains Playwright helpers and runners, Node Testcontainers factories, a .NET `dotnet test` runner, and test-generation helpers. The IDE exposes testing actions through its API/UI and desktop IPC.

## Playwright

The package source contains extended fixtures, page-object helpers, report parsing, recorder/healing utilities, and a runner. The package currently exposes only its root entry point in `package.json`; these source modules are not published as the documented `@lord/testing/playwright` subpath. The Playwright CLI script runs a project’s installed Playwright tests.

The app also has a test-generation helper. Generation is a prompt/template capability; it does not guarantee that the generated test is valid for a particular project.

## Node Testcontainers

The package source contains factories for PostgreSQL, Redis, MongoDB, MySQL, and generic containers. Running a container test requires a working Docker daemon and the project’s dependencies. These helpers also lack configured package subpath exports, so consumers should not rely on the illustrative `@lord/testing/testcontainers` import path.

## .NET Testcontainers

The package can execute an existing `.csproj` or `.sln` using `dotnet test` after checking Docker availability. It also generates fixture/test templates for xUnit, NUnit, and MSTest. Generated templates are starting points and may need package-version, framework, and real service assertions adjusted for the target project.

## Commands

```bash
pnpm test                 # package test scripts through Turbo
pnpm test:e2e             # Playwright E2E suite
pnpm test:integration     # configured Testcontainers integration command
```

**Known command mismatch:** `packages/testing/package.json` points `test:integration` at `test/integration`, while the tracked integration test is under `tests/integration/containers.test.ts`. Correct the script path before treating the integration command’s result as meaningful. The package’s desktop/web `test` scripts are placeholders that exit successfully; they are not UI test coverage.

## What test results mean

Unit tests cover utility, agent-runtime, MCP, UI-model, and integration helper behavior. The repository also has Playwright specs for the IDE shell. This documentation does not claim those suites were run in the current workspace. Release acceptance still needs clean-machine workflows on each target OS, including Docker-dependent tests where supported.
