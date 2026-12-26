import { allEndpoints, type Endpoint } from '@app/contracts';
import { createTestApp } from '@app/core/testing';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { entities } from '../features';
import { AppModule } from './app.module';

describe('api', () => {
  let database: TestDatabase;
  let app: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    database = await createTestDatabase({ entities });
    app = await createTestApp(AppModule);
  });
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  it('is ready', async () => {
    expect((await app.inject('/ready')).statusCode).toBe(200);
  });

  // Fastify refuses to register a route twice, so an app that starts has each one at most once.
  it('serves every endpoint of the contracts', () => {
    const fastify = app.getHttpAdapter().getInstance();
    const missing = allEndpoints.filter(({ method, path }) => !fastify.hasRoute({ method, url: path }));
    expect(missing.map(nameOf)).toEqual([]);
  });

  it('answers 401 without a session on every endpoint that is not public', async () => {
    const answers: Record<string, string> = {};
    for (const endpoint of allEndpoints.filter(({ access }) => access !== 'public')) {
      const url = endpoint.path.replaceAll(/:\w+/g, '0197a000-0000-7000-8000-000000000000');
      const answer = await app.inject({ method: endpoint.method, url });
      if (answer.statusCode !== 401) answers[nameOf(endpoint)] = `${answer.statusCode} ${answer.body}`;
    }
    expect(answers).toEqual({});
  });

  it('starts in production with nothing but the settings it uses', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('PUBLIC_URL', 'https://app.example.com');
    vi.stubEnv('COOKIE_SECRET', 'c'.repeat(40));
    const production = await createTestApp(AppModule);
    expect((await production.inject('/ready')).statusCode).toBe(200);
    await production.close();
  });

  it('shows the API reference in development only', async () => {
    const statuses = async () => [
      (await app.inject('/api/openapi.json')).statusCode,
      (await app.inject('/api/docs')).statusCode,
    ];
    expect(await statuses()).toEqual([200, 200]);
    const { components } = (await app.inject('/api/openapi.json')).json();
    expect(components.securitySchemes.session.name).toBe('session');
    vi.stubEnv('NODE_ENV', 'production');
    expect(await statuses()).toEqual([404, 404]);
  });
});

const nameOf = ({ method, path }: Endpoint) => `${method} ${path}`;
