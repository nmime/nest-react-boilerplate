import { auditEntities } from '@app/audit';
import { authEntities } from '@app/auth';
import { type Broadcast, type OutputOf, broadcastsApi, permissionsOf, type Role } from '@app/contracts';
import { CoreModule } from '@app/core';
import { createTestApp } from '@app/core/testing';
import { DatabaseModule, newId, sql, UnitOfWork } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { JobQueue, jobsEntities, JobsWorkerModule, PermanentFailure } from '@app/jobs';
import { MessageDelivery } from '@app/notifications';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { broadcastsEntities } from './broadcast.entity';
import { BroadcastsModule, BroadcastsWorkerModule } from './broadcasts.module';
import { FanOutHandler } from './fan-out.handler';

const entities = [...authEntities, ...auditEntities, ...jobsEntities, ...broadcastsEntities];
const actorId = newId();
const draft = { title: 'News', body: 'Hello', channels: ['email'], audience: { locale: null } };

const email = vi.fn<MessageDelivery['email']>();
const telegram = vi.fn<MessageDelivery['telegram']>();
const receivers = () => email.mock.calls.map(([{ to }]) => to);

describe('broadcasts', { timeout: 60_000 }, () => {
  let database: TestDatabase;
  let app: Awaited<ReturnType<typeof createTestApp>>;
  let worker: TestingModule | undefined;
  let role: Role = 'admin';

  beforeAll(async () => {
    database = await createTestDatabase({ entities });
    process.env.JOBS_CONCURRENCY = '20';
    app = await createTestApp(
      { imports: [DatabaseModule.forRoot({ entities }), BroadcastsModule] },
      {
        principal: () => ({
          userId: actorId,
          sessionId: newId(),
          roles: [role],
          permissions: permissionsOf([role]),
          locale: 'en',
        }),
      },
    );
  });
  beforeEach(async () => {
    role = 'admin';
    email.mockReset().mockResolvedValue(undefined);
    telegram.mockReset().mockResolvedValue(undefined);
    // The author has no address, so nothing is ever sent to them.
    await sql(
      database.em(),
      `insert into users (id, display_name, locale, roles) values (?, 'Admin', 'en', '{admin}')`,
      [actorId],
    );
  });
  afterEach(async () => {
    await worker?.close();
    worker = undefined;
    await database.clear();
  });
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  async function startWorker() {
    worker = await Test.createTestingModule({
      imports: [
        CoreModule.forRoot({ name: 'test' }),
        DatabaseModule.forRoot({ entities }),
        JobsWorkerModule,
        BroadcastsWorkerModule,
      ],
    })
      .overrideProvider(MessageDelivery)
      .useValue({ email, telegram })
      .compile();
    await worker.init();
  }

  /** Accounts `<prefix>1@example.com` and so on, with confirmed addresses. */
  const addUsers = (count: number, prefix = 'user', { locale = 'en', status = 'active', verified = true } = {}) =>
    sql(
      database.em(),
      `insert into users (id, email, email_verified_at, display_name, locale, status, roles)
       select gen_random_uuid(), ?::text || n || '@example.com', case when ?::boolean then now() end, 'User', ?, ?, '{user}'
       from generate_series(1, ?::int) n`,
      [prefix, verified, locale, status, count],
    );
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object) =>
    app.inject({ method, url: `/api/admin/broadcasts${path}`, ...(payload && { payload }) });
  const get = async (id: string): Promise<Broadcast> => (await call('GET', `/${id}`)).json();
  async function send(content = {}): Promise<string> {
    const { id } = (await call('POST', '', { ...draft, ...content })).json();
    expect((await call('POST', `/${id}/send`)).json()).toMatchObject({ status: 'sending' });
    return id;
  }
  const makeDue = () => sql(database.em(), `update jobs set run_at = now() where state = 'pending' and run_at > now()`);
  const until = (id: string, expected: object) =>
    expect.poll(() => makeDue().then(() => get(id)), { timeout: 50_000, interval: 200 }).toMatchObject(expected);
  const deliveries = () =>
    sql<{ key: string; delay: number }>(
      database.em(),
      `select j.key, extract(epoch from j.run_at - b.started_at)::float8 as delay
       from jobs j cross join broadcasts b where j.name = 'broadcasts.deliver'`,
    );
  /** The fan-out without a worker, as one run of its job. */
  const fanOut = (broadcastId: string, queue = new JobQueue()) =>
    new FanOutHandler(new UnitOfWork(database.orm.em), queue).handle(
      { broadcastId },
      { signal: new AbortController().signal },
    );

  it('has the table the entity describes', async () => {
    expect(await database.schemaDiff()).toBe('');
  });

  it('edits and removes drafts only', async () => {
    const { id } = (await call('POST', '', draft)).json();
    const edited = { title: 'Новости', body: 'Привет', channels: ['email', 'telegram'], audience: { locale: 'ru' } };
    expect((await call('PUT', `/${id}`, edited)).json()).toMatchObject({ ...edited, status: 'draft' });
    expect((await call('POST', '', { ...draft, channels: [] })).statusCode).toBe(422);
    expect((await call('POST', `/${id}/cancel`)).json().code).toBe('broadcast_not_editable');

    await call('POST', `/${id}/send`);
    for (const again of [
      await call('PUT', `/${id}`, draft),
      await call('DELETE', `/${id}`),
      await call('POST', `/${id}/send`),
    ]) {
      expect([again.statusCode, again.json().code]).toEqual([409, 'broadcast_not_editable']);
    }

    const other = (await call('POST', '', draft)).json();
    const page: OutputOf<typeof broadcastsApi.list> = (await call('GET', '?limit=1')).json();
    expect(page).toMatchObject({ items: [{ id: other.id }], nextCursor: expect.any(String) });
    expect((await call('GET', `?cursor=${page.nextCursor}`)).json()).toMatchObject({ items: [{ id }] });
    expect((await call('GET', '?status=sending')).json().items).toHaveLength(1);
    expect((await call('DELETE', `/${other.id}`)).statusCode).toBe(204);
    expect((await call('GET', `/${other.id}`)).statusCode).toBe(404);
    role = 'support';
    expect((await call('POST', '', draft)).statusCode).toBe(403);
  });

  it('reaches each of 1,200 accounts once and counts right with many workers', async () => {
    await addUsers(1200);
    await addUsers(5, 'blocked', { status: 'blocked' });
    await addUsers(5, 'unverified', { verified: false });
    email.mockImplementation(async ({ to }) => {
      if (/^user\d*7@/.test(to)) throw new PermanentFailure('SMTP RCPT TO EENVELOPE 550');
    });
    const id = await send();
    await startWorker();
    await until(id, { status: 'sent', deliveries: { total: 1200, delivered: 1080, failed: 120 } });
    expect((await get(id)).finishedAt).not.toBeNull();
    expect(new Set(receivers()).size).toBe(1200);
    expect(email).toHaveBeenCalledTimes(1200);
    const left = await sql(database.em(), `select 1 from jobs where state <> 'done'`);
    expect(left).toEqual([]);
    const audit = await sql(database.em(), 'select action, actor_id, target_id from audit_events');
    expect(audit).toEqual([{ action: 'broadcast.sent', actor_id: actorId, target_id: id }]);
  });

  it('uses each channel an account has, in the chosen language only', async () => {
    await addUsers(1, 'ru', { locale: 'ru' });
    await addUsers(1, 'en');
    await sql(
      database.em(),
      `insert into user_identities (id, user_id, provider, subject, profile)
       select gen_random_uuid(), id, 'telegram', locale || '-chat', '{}' from users where id <> ?`,
      [actorId],
    );
    const id = await send({ channels: ['email', 'telegram'], audience: { locale: 'ru' } });
    await startWorker();
    await until(id, { status: 'sent', deliveries: { total: 2, delivered: 2, failed: 0 } });
    expect(receivers()).toEqual(['ru1@example.com']);
    expect(telegram.mock.calls).toMatchObject([[{ chatId: 'ru-chat', title: 'News', body: 'Hello' }]]);
  });

  it('ends at once when the audience is empty', async () => {
    const id = await send();
    await startWorker();
    await until(id, { status: 'sent', deliveries: { total: 0 } });
  });

  it('goes on after a crash without duplicates, faster than 20 messages a minute', async () => {
    await addUsers(1200);
    const id = await send();
    const queue = new JobQueue();
    const add = queue.enqueueMany.bind(queue);
    vi.spyOn(queue, 'enqueueMany')
      .mockImplementationOnce(add)
      .mockImplementationOnce(async (...args) => {
        await add(...args);
        throw new Error('crash');
      });
    await expect(fanOut(id, queue)).rejects.toThrow('crash');
    // The first 500 accounts include the author, who has no address.
    expect(await get(id)).toMatchObject({ status: 'sending', deliveries: { total: 499 } });
    // Finished jobs give their key free, so only the cursor can prevent a second delivery.
    await sql(database.em(), `update jobs set state = 'done', finished_at = now() where name = 'broadcasts.deliver'`);

    await fanOut(id);
    await fanOut(id);
    const created = await deliveries();
    expect(created).toHaveLength(1200);
    expect(new Set(created.map(({ key }) => key)).size).toBe(1200);
    expect(await get(id)).toMatchObject({ deliveries: { total: 1200 } });
    expect(Math.max(...created.map(({ delay }) => delay))).toBeLessThan(60);
  });

  it('stops in the middle when it is canceled', async () => {
    await addUsers(1200);
    const id = await send();
    email.mockImplementation(async () => {
      if (email.mock.calls.length === 100) expect((await call('POST', `/${id}/cancel`)).statusCode).toBe(200);
    });
    await startWorker();
    await until(id, { status: 'canceled' });
    const unfinished = () => sql(database.em(), 'select 1 from jobs where finished_at is null');
    await expect.poll(() => makeDue().then(unfinished), { timeout: 10_000 }).toEqual([]);

    const { status, deliveries: counts, finishedAt } = await get(id);
    expect([status, counts.delivered]).toEqual(['canceled', email.mock.calls.length]);
    expect(counts.delivered).toBeLessThan(1000);
    expect(finishedAt).not.toBeNull();
    const audit = await sql(database.em(), 'select action from audit_events order by id');
    expect(audit).toEqual([{ action: 'broadcast.sent' }, { action: 'broadcast.canceled' }]);
  });

  it('takes back only the deliveries of the canceled broadcast', async () => {
    await addUsers(3);
    const [canceled, other] = [await send(), await send()];
    await fanOut(canceled);
    await fanOut(other);
    expect((await call('POST', `/${canceled}/cancel`)).statusCode).toBe(200);
    const left = await sql<{ key: string }>(database.em(), `select key from jobs where name = 'broadcasts.deliver'`);
    expect(left.map(({ key }) => key.split(':')[0])).toEqual([other, other, other]);
  });

  it('shows a fan-out that was given up among the jobs, where it can be started again', async () => {
    await addUsers(1);
    const id = await send();
    await sql(database.em(), `update jobs set state = 'dead', finished_at = now()`);
    role = 'owner';
    const { items } = (await app.inject('/api/admin/jobs?state=dead')).json();
    expect(items).toMatchObject([{ name: 'broadcasts.fan-out', key: id }]);
    expect((await app.inject({ method: 'POST', url: `/api/admin/jobs/${items[0].id}/retry` })).statusCode).toBe(200);
    await startWorker();
    await until(id, { status: 'sent', deliveries: { total: 1, delivered: 1 } });
  });

  it('is not held up by an earlier broadcast that cannot be sent, and can repeat that one', async () => {
    await addUsers(3);
    email.mockImplementation(async ({ data }) => {
      if (JSON.stringify(data).includes('Broken')) throw new Error('render failed');
    });
    const broken = await send({ title: 'Broken' });
    const next = await send({ title: 'Next' });
    await startWorker();
    await until(next, { status: 'sent', deliveries: { total: 3, delivered: 3 } });
    await sql(database.em(), `update jobs set attempts = 7 where finished_at is null and name = 'broadcasts.deliver'`);
    await until(broken, { status: 'sent', deliveries: { total: 3, delivered: 0, failed: 3 } });

    email.mockResolvedValue(undefined);
    const dead = () => sql(database.em(), `select 1 from jobs where state = 'dead'`);
    await expect.poll(dead).toHaveLength(3);
    await sql(
      database.em(),
      `update jobs set state = 'pending', attempts = 0, finished_at = null where state = 'dead'`,
    );
    await until(broken, { status: 'sent', deliveries: { total: 3, delivered: 3, failed: 0 } });
  });
});
