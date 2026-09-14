// LORD IDE — Testcontainers Node.js presets
// Ready-to-use container factories for common infrastructure in Node.js tests

import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import {
  RedisContainer,
  type StartedRedisContainer,
} from '@testcontainers/redis';
import {
  MongoDBContainer,
  type StartedMongoDBContainer,
} from '@testcontainers/mongodb';
import {
  MySqlContainer,
  type StartedMySqlContainer,
} from '@testcontainers/mysql';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';

// Re-export types
export type {
  StartedPostgreSqlContainer,
  StartedRedisContainer,
  StartedMongoDBContainer,
  StartedMySqlContainer,
  StartedTestContainer,
};

// ── PostgreSQL ────────────────────────────────────────────────────────────────

export interface PostgresOptions {
  database?: string;
  username?: string;
  password?: string;
  image?: string;
}

/** Start a PostgreSQL container for testing */
export async function startPostgres(
  options: PostgresOptions = {},
): Promise<StartedPostgreSqlContainer> {
  const container = new PostgreSqlContainer(options.image ?? 'postgres:16-alpine')
    .withDatabase(options.database ?? 'lord_test')
    .withUsername(options.username ?? 'lord')
    .withPassword(options.password ?? 'lord_test_pwd');

  return container.start();
}

/** Get connection string from a started Postgres container */
export function getPostgresUrl(container: StartedPostgreSqlContainer): string {
  return container.getConnectionUri();
}

// ── Redis ─────────────────────────────────────────────────────────────────────

export interface RedisOptions {
  image?: string;
  password?: string;
}

/** Start a Redis container for testing */
export async function startRedis(
  options: RedisOptions = {},
): Promise<StartedRedisContainer> {
  let container = new RedisContainer(options.image ?? 'redis:7-alpine');
  if (options.password) {
    container = container.withPassword(options.password);
  }
  return container.start();
}

/** Get Redis connection URL from a started container */
export function getRedisUrl(container: StartedRedisContainer): string {
  return container.getConnectionUrl();
}

// ── MongoDB ───────────────────────────────────────────────────────────────────

export interface MongoOptions {
  image?: string;
  username?: string;
  password?: string;
}

/** Start a MongoDB container for testing */
export async function startMongoDB(
  options: MongoOptions = {},
): Promise<StartedMongoDBContainer> {
  const container = new MongoDBContainer(options.image ?? 'mongo:7');
  return container.start();
}

/** Get MongoDB URI from a started container */
export function getMongoUri(container: StartedMongoDBContainer): string {
  return container.getConnectionString();
}

// ── MySQL ─────────────────────────────────────────────────────────────────────

export interface MySQLOptions {
  database?: string;
  username?: string;
  password?: string;
  rootPassword?: string;
  image?: string;
}

/** Start a MySQL container for testing */
export async function startMySQL(
  options: MySQLOptions = {},
): Promise<StartedMySqlContainer> {
  const container = new MySqlContainer(options.image ?? 'mysql:8')
    .withDatabase(options.database ?? 'lord_test')
    .withUsername(options.username ?? 'lord')
    .withUserPassword(options.password ?? 'lord_test_pwd')
    .withRootPassword(options.rootPassword ?? 'root_pwd');

  return container.start();
}

// ── Generic container factory ─────────────────────────────────────────────────

export interface GenericContainerOptions {
  image: string;
  ports?: number[];
  env?: Record<string, string>;
  waitStrategy?: 'log' | 'http' | 'port';
  waitLog?: string;
  waitPort?: number;
  waitPath?: string;
}

/** Start any Docker container generically */
export async function startGenericContainer(
  options: GenericContainerOptions,
): Promise<StartedTestContainer> {
  let container = new GenericContainer(options.image);

  if (options.ports) {
    container = container.withExposedPorts(...options.ports);
  }

  if (options.env) {
    container = container.withEnvironment(options.env);
  }

  if (options.waitStrategy === 'log' && options.waitLog) {
    container = container.withWaitStrategy(Wait.forLogMessage(options.waitLog));
  } else if (options.waitStrategy === 'port' && options.waitPort) {
    container = container.withWaitStrategy(Wait.forListeningPorts());
  } else if (options.waitStrategy === 'http' && options.waitPath) {
    container = container.withWaitStrategy(
      Wait.forHttp(options.waitPath, options.waitPort ?? 80),
    );
  }

  return container.start();
}

// ── Vitest integration helpers ────────────────────────────────────────────────

/**
 * Vitest globalSetup helper — starts containers before the test suite
 * and tears them down after.
 *
 * Usage in vitest.config.ts:
 *   globalSetup: ['./setup/containers.ts']
 */
export function createContainerSetup(factories: Array<() => Promise<StartedTestContainer>>) {
  let containers: StartedTestContainer[] = [];

  return {
    async setup() {
      containers = await Promise.all(factories.map((f) => f()));
      return containers;
    },
    async teardown() {
      await Promise.allSettled(containers.map((c) => c.stop()));
    },
  };
}
