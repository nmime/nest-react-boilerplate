import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer } from 'testcontainers';
import { createTemplate, dropDatabase } from './server';

type Stop = () => Promise<unknown>;
/** Servers from the environment outlive the run. */
const keep: Stop = () => Promise.resolve();

/**
 * Runs once before the integration specs of a project; see vitest.int.config.ts. Servers come from TEST_DATABASE_URL
 * (a role that may create databases) and TEST_REDIS_URL, or from containers when these are not set.
 */
export async function setup(): Promise<Stop> {
  const containers = await Promise.all([startPostgres(), startRedis()]);
  // Modules under test read the usual variable.
  process.env.REDIS_URL = process.env.TEST_REDIS_URL;
  const template = await createTemplate();
  process.env.TEST_DATABASE_TEMPLATE = template;
  return async () => {
    await dropDatabase(template);
    await Promise.all(containers.map((stop) => stop()));
  };
}

async function startPostgres(): Promise<Stop> {
  if (process.env.TEST_DATABASE_URL) return keep;
  const container = await new PostgreSqlContainer('postgres:18.7-alpine')
    .withCommand(['postgres', '-c', 'fsync=off', '-c', 'max_connections=300'])
    .start();
  process.env.TEST_DATABASE_URL = container.getConnectionUri();
  return () => container.stop();
}

async function startRedis(): Promise<Stop> {
  if (process.env.TEST_REDIS_URL) return keep;
  const container = await new GenericContainer('redis:8.6.10-alpine').withExposedPorts(6379).start();
  process.env.TEST_REDIS_URL = `redis://${container.getHost()}:${container.getMappedPort(6379)}`;
  return () => container.stop();
}
