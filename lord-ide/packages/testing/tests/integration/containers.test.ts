// LORD IDE — Testcontainers integration tests
// Demonstrates starting real containers in Node.js test suites

import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import {
  startPostgres,
  startRedis,
  getPostgresUrl,
  getRedisUrl,
  type StartedPostgreSqlContainer,
  type StartedRedisContainer,
} from '../../src/testcontainers/node/index.js';

describe('Testcontainers Node.js Integration', () => {
  let pgContainer: StartedPostgreSqlContainer;
  let redisContainer: StartedRedisContainer;

  beforeAll(async () => {
    // Start both containers in parallel
    [pgContainer, redisContainer] = await Promise.all([
      startPostgres({ database: 'lord_test' }),
      startRedis(),
    ]);
  }, 60_000);

  afterAll(async () => {
    await Promise.allSettled([
      pgContainer?.stop(),
      redisContainer?.stop(),
    ]);
  });

  it('starts PostgreSQL container and returns a connection URL', () => {
    const url = getPostgresUrl(pgContainer);
    expect(url).toMatch(/^postgres(ql)?:\/\//);
    expect(url).toContain('lord_test');
  });

  it('starts Redis container and returns a connection URL', () => {
    const url = getRedisUrl(redisContainer);
    expect(url).toMatch(/^redis:\/\//);
  });

  it('PostgreSQL container host is reachable', () => {
    const host = pgContainer.getHost();
    expect(host).toBeTruthy();
  });

  it('PostgreSQL container exposes a port', () => {
    const port = pgContainer.getMappedPort(5432);
    expect(port).toBeGreaterThan(0);
  });

  it('Redis container exposes a port', () => {
    const port = redisContainer.getMappedPort(6379);
    expect(port).toBeGreaterThan(0);
  });
});
