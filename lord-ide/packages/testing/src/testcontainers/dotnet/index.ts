// LORD IDE — .NET Testcontainers integration guide
// Provides configuration templates and helper generators for .NET test projects

/**
 * .NET Testcontainers usage patterns for LORD IDE.
 * The .NET runtime runs natively — these are code generators and templates
 * for agent-assisted .NET test setup.
 */

import type { TestRunResult } from '@lord/core';
import { lordBus, EVENTS } from '@lord/core';
import { runCommand } from '../../index.js';

export interface DotnetContainerTemplate {
  language: 'csharp';
  framework: 'xunit' | 'nunit' | 'mstest';
  container: 'postgres' | 'redis' | 'mongodb' | 'mysql' | 'mssql' | 'rabbitmq';
}

/** Generate a .NET Testcontainers test class */
export function generateDotnetTestClass(options: DotnetContainerTemplate): string {
  const { framework, container } = options;

  const usingStatements = buildUsings(container, framework);
  const containerSetup = buildContainerSetup(container);
  const testBody = buildTestBody(container, framework);

  return `${usingStatements}

namespace LordTests;

${containerSetup}

${testBody}
`;
}

function buildUsings(container: string, framework: string): string {
  const usings = [
    'using DotNet.Testcontainers.Builders;',
    'using Testcontainers.PostgreSql;'.replace('PostgreSql', mapContainer(container)),
  ];

  if (framework === 'xunit') usings.push('using Xunit;');
  else if (framework === 'nunit') usings.push('using NUnit.Framework;');
  else if (framework === 'mstest') usings.push('using Microsoft.VisualStudio.TestTools.UnitTesting;');

  return usings.join('\n');
}

function mapContainer(c: string): string {
  const map: Record<string, string> = {
    postgres: 'PostgreSql',
    redis: 'Redis',
    mongodb: 'MongoDb',
    mysql: 'MySql',
    mssql: 'MsSql',
    rabbitmq: 'RabbitMq',
  };
  return map[c] ?? 'PostgreSql';
}

function buildContainerSetup(container: string): string {
  const className = mapContainer(container);
  return `public class ${className}ContainerFixture : IAsyncLifetime
{
    private readonly ${className}Container _container = new ${className}Builder()
        .WithImage("${getDefaultImage(container)}")
        .Build();

    public string ConnectionString => _container.GetConnectionString();

    public Task InitializeAsync() => _container.StartAsync();

    public Task DisposeAsync() => _container.StopAsync();
}`;
}

function buildTestBody(container: string, framework: string): string {
  const className = mapContainer(container);
  const attr = framework === 'xunit' ? '[Fact]' :
    framework === 'nunit' ? '[Test]' : '[TestMethod]';

  return `public class ${className}IntegrationTests : IClassFixture<${className}ContainerFixture>
{
    private readonly ${className}ContainerFixture _fixture;

    public ${className}IntegrationTests(${className}ContainerFixture fixture)
    {
        _fixture = fixture;
    }

    ${attr}
    public async Task Should_Connect_To_${className}()
    {
        // Arrange
        var connectionString = _fixture.ConnectionString;

        // Act & Assert
        Assert.NotNull(connectionString);
        // Add your connection test here
        await Task.CompletedTask;
    }
}`;
}

/** Execute a real .NET Testcontainers suite via `dotnet test`, with Docker availability preflight. */
export async function runDotnetContainerTest(
  projectOrSlnPath: string,
  options: { cwd?: string; filter?: string; timeoutMs?: number; onOutput?: (data: string) => void } = {},
): Promise<TestRunResult> {
  const startedAt = Date.now();
  void lordBus.emit(EVENTS.TEST_RUN_START, { framework: 'testcontainers', target: projectOrSlnPath });

  const dockerCheck = await runCommand('docker', ['info', '--format', 'ok'], { timeoutMs: 10_000 });
  if (dockerCheck.exitCode !== 0 || !dockerCheck.stdout.includes('ok')) {
    const run: TestRunResult = {
      framework: 'testcontainers',
      passed: 0,
      failed: 1,
      skipped: 0,
      duration: Date.now() - startedAt,
      failures: [
        {
          testName: 'docker availability',
          message: 'Docker is not running. Start Docker Desktop (or dockerd) to run .NET Testcontainers tests.',
        },
      ],
    };
    void lordBus.emit(EVENTS.TEST_RUN_END, { framework: 'testcontainers', result: run });
    return run;
  }

  const args = ['test', projectOrSlnPath, '--verbosity', 'normal'];
  if (options.filter) args.push('--filter', options.filter);

  const res = await runCommand('dotnet', args, {
    ...(options.cwd ? { cwd: options.cwd } : {}),
    timeoutMs: options.timeoutMs ?? 300_000,
    ...(options.onOutput ? { onOutput: options.onOutput } : {}),
  });

  const combined = `${res.stdout}\n${res.stderr}`;
  const passedMatch = /Passed:\s*(\d+)/i.exec(combined);
  const failedMatch = /Failed:\s*(\d+)/i.exec(combined);
  const skippedMatch = /Skipped:\s*(\d+)/i.exec(combined);

  const passed = passedMatch ? Number(passedMatch[1]) : res.exitCode === 0 ? 1 : 0;
  const failed = failedMatch ? Number(failedMatch[1]) : res.exitCode === 0 ? 0 : 1;
  const skipped = skippedMatch ? Number(skippedMatch[1]) : 0;

  const run: TestRunResult = {
    framework: 'testcontainers',
    passed,
    failed,
    skipped,
    duration: Date.now() - startedAt,
    failures:
      res.exitCode === 0
        ? []
        : [
            {
              testName: 'dotnet test',
              message: (res.stderr || res.stdout || `dotnet test exited with code ${res.exitCode}`).slice(0, 2000),
            },
          ],
  };
  void lordBus.emit(EVENTS.TEST_RUN_END, { framework: 'testcontainers', result: run });
  return run;
}

function getDefaultImage(container: string): string {
  const images: Record<string, string> = {
    postgres: 'postgres:16-alpine',
    redis: 'redis:7-alpine',
    mongodb: 'mongo:7',
    mysql: 'mysql:8',
    mssql: 'mcr.microsoft.com/mssql/server:2022-latest',
    rabbitmq: 'rabbitmq:3-management-alpine',
  };
  return images[container] ?? 'postgres:16-alpine';
}

/** Generate the .csproj additions needed for Testcontainers */
export function generateCsprojPackages(container: string): string {
  const pkg = mapContainer(container);
  return `<!-- Add to your .csproj -->
<ItemGroup>
  <PackageReference Include="Testcontainers" Version="3.*" />
  <PackageReference Include="Testcontainers.${pkg}" Version="3.*" />
</ItemGroup>`;
}

/** Get the NuGet install command for a given container module */
export function getDotnetAddCommand(container: string): string {
  return `dotnet add package Testcontainers.${mapContainer(container)}`;
}
