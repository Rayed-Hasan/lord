// LORD IDE — .NET Testcontainers integration guide
// Provides configuration templates and helper generators for .NET test projects

/**
 * .NET Testcontainers usage patterns for LORD IDE.
 * The .NET runtime runs natively — these are code generators and templates
 * for agent-assisted .NET test setup.
 */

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
