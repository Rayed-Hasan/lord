// LORD IDE — Testcontainers preset configurations
// Quick-start container stacks for common app patterns

import type { PostgresOptions, RedisOptions, MongoOptions } from './node/index.js';

export interface ContainerStack {
  name: string;
  description: string;
  containers: Array<{
    type: 'postgres' | 'redis' | 'mongodb' | 'mysql';
    options?: PostgresOptions | RedisOptions | MongoOptions;
  }>;
}

/** Pre-defined stacks for common app architectures */
export const CONTAINER_STACKS: ContainerStack[] = [
  {
    name: 'web-app',
    description: 'Standard web app: PostgreSQL + Redis',
    containers: [
      { type: 'postgres', options: { database: 'app_test' } },
      { type: 'redis' },
    ],
  },
  {
    name: 'microservices',
    description: 'Microservices: PostgreSQL + Redis + MongoDB',
    containers: [
      { type: 'postgres' },
      { type: 'redis' },
      { type: 'mongodb' },
    ],
  },
  {
    name: 'api-only',
    description: 'REST API: PostgreSQL only',
    containers: [
      { type: 'postgres', options: { database: 'api_test' } },
    ],
  },
  {
    name: 'ecommerce',
    description: 'E-commerce: PostgreSQL + Redis + MongoDB',
    containers: [
      { type: 'postgres', options: { database: 'shop_test' } },
      { type: 'redis', options: { } },
      { type: 'mongodb' },
    ],
  },
];

/** Get a preset stack by name */
export function getStack(name: string): ContainerStack | undefined {
  return CONTAINER_STACKS.find((s) => s.name === name);
}
