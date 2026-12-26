import { auditEntities } from '@app/audit';
import { permissionsOf } from '@app/contracts';
import type { Principal } from '@app/core';
import { createTestApp } from '@app/core/testing';
import { DatabaseModule, newId } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Job, jobsEntities } from './job.entity';
import { JobsModule } from './jobs.module';

const entities = [...jobsEntities, ...auditEntities];

const owner: Principal = {
  userId: newId(),
  sessionId: newId(),
  roles: ['owner'],
  permissions: permissionsOf(['owner']),
  locale: 'en',
};

describe('jobs admin API', () => {
  let database: TestDatabase;
  let app: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    database = await createTestDatabase({ entities });
    app = await createTestApp(
      { imports: [DatabaseModule.forRoot({ entities }), JobsModule] },
      { principal: () => owner },
    );
  });
  afterEach(() => database.clear());
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  const add = async (values: Partial<Job>) => {
    const id = newId();
    await database.em().insert(Job, { id, name: 'test.work', payload: { secret: 'link' }, ...values });
    return id;
  };
  const get = async (path: string) => (await app.inject(`/api/admin/jobs${path}`)).json();
  const retry = (id: string) => app.inject({ method: 'POST', url: `/api/admin/jobs/${id}/retry` });

  it('lists newest first, page by page, filtered, and without payloads', async () => {
    const dead = await add({ state: 'dead', finishedAt: new Date(), lastError: 'Error: boom' });
    const other = await add({ name: 'test.other' });
    const newest = await add({});

    const first = await get('?limit=2');
    expect(first.items.map(({ id }: { id: string }) => id)).toEqual([newest, other]);
    expect(await get(`?limit=2&cursor=${first.nextCursor}`)).toMatchObject({ items: [{ id: dead }], nextCursor: null });
    expect((await get('?state=dead')).items).toEqual([
      expect.objectContaining({ id: dead, lastError: 'Error: boom', key: null }),
    ]);
    expect((await get('?name=test.other')).items).toMatchObject([{ id: other }]);
    expect(JSON.stringify(first)).not.toContain('link');
  });

  it('counts jobs by state', async () => {
    await add({ state: 'dead', finishedAt: new Date() });
    await add({ name: 'test.other' });
    await add({});
    expect(await get('/stats')).toEqual({
      byState: { pending: 2, running: 0, done: 0, dead: 1 },
      names: ['test.other', 'test.work'],
    });
  });

  it('starts a dead job again, and only a dead one', async () => {
    const id = await add({ state: 'dead', finishedAt: new Date(), attempts: 8 });
    const answer = await retry(id);
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toMatchObject({ id, state: 'pending', attempts: 0, finishedAt: null });

    const again = await retry(id);
    expect([again.statusCode, again.json().code]).toEqual([409, 'job_not_retryable']);
    expect((await retry(newId())).statusCode).toBe(404);
  });

  it('does not retry past a newer job with the same key', async () => {
    const id = await add({ state: 'dead', finishedAt: new Date(), key: 'a' });
    await add({ key: 'a' });
    expect((await retry(id)).statusCode).toBe(409);
  });
});
