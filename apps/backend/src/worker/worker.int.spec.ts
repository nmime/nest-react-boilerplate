import { seedUsers } from '@app/auth';
import type { Broadcast } from '@app/contracts';
import { createTestApp } from '@app/core/testing';
import { UnitOfWork } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../api/app.module';
import { entities } from '../features';
import { WorkerModule } from './worker.module';

describe('worker', () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase({ entities });
  });
  afterAll(() => database?.close());

  it('runs a job that a request to the API has enqueued', async () => {
    const api = await createTestApp(AppModule);
    const worker = await createTestApp(WorkerModule);
    try {
      await api.get(UnitOfWork).run(seedUsers);
      const login = await api.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'admin@example.com', password: 'password1234' },
      });
      expect(login.statusCode).toBe(200);
      const cookies = Object.fromEntries(login.cookies.map(({ name, value }) => [name, value]));
      const send = async (method: 'GET' | 'POST', path: string, payload?: object): Promise<Broadcast> =>
        (await api.inject({ method, url: `/api/admin/broadcasts${path}`, cookies, payload })).json();

      // The demo accounts have no Telegram, so the fan-out ends without anything to deliver.
      const { id } = await send('POST', '', {
        title: 'News',
        body: 'Text',
        channels: ['telegram'],
        audience: { locale: null },
      });
      expect(await send('POST', `/${id}/send`)).toMatchObject({ status: 'sending' });
      await expect
        .poll(() => send('GET', `/${id}`), { timeout: 15_000 })
        .toMatchObject({ status: 'sent', deliveries: { total: 0 } });
    } finally {
      await worker.close();
      await api.close();
    }
  });

  it('starts in production with nothing but the settings it uses', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', 'smtp://localhost:2525');
    vi.stubEnv('MAIL_FROM', 'App <no-reply@example.com>');
    const worker = await createTestApp(WorkerModule);
    expect((await worker.inject('/ready')).statusCode).toBe(200);
    await worker.close();
  });
});
