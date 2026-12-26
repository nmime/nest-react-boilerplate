import { sql } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineJob } from './job';
import { Job, jobsEntities } from './job.entity';
import { JobQueue } from './job-queue';
import { type ClaimedJob, JobStore } from './job-store';

const work = defineJob({ name: 'test.work', schema: z.object({ n: z.number() }) });

describe('job queue in PostgreSQL', () => {
  const queue = new JobQueue();
  let database: TestDatabase;
  let store: JobStore;

  beforeAll(async () => {
    database = await createTestDatabase({ entities: jobsEntities });
    store = new JobStore(database.orm.em);
  });
  afterEach(() => database.clear());
  afterAll(() => database?.close());

  const enqueue = (n: number, options?: { key?: string; runAt?: Date }) =>
    database.em().transactional((em) => queue.enqueue(em, work, { n }, options));
  const jobs = () => database.em().find(Job, {}, { orderBy: { id: 'asc' } });
  const claimOne = async (): Promise<ClaimedJob> => {
    const [job] = await store.claim([work.name], false, 1);
    if (!job) throw new Error('Nothing to claim');
    return job;
  };

  it('keeps a job only when the business transaction commits', async () => {
    const failed = database.em().transactional(async (em) => {
      await queue.enqueue(em, work, { n: 1 });
      throw new Error('undo');
    });
    await expect(failed).rejects.toThrow('undo');
    expect(await jobs()).toEqual([]);

    expect(await enqueue(2)).toBe(true);
    expect(await jobs()).toMatchObject([{ name: 'test.work', payload: { n: 2 }, state: 'pending', attempts: 0 }]);
  });

  it('refuses to enqueue outside a transaction', async () => {
    await expect(queue.enqueue(database.em(), work, { n: 1 })).rejects.toThrow('transaction');
  });

  it('holds one unfinished job per key', async () => {
    expect(await enqueue(1, { key: 'a' })).toBe(true);
    expect(await enqueue(2, { key: 'a' })).toBe(false);
    const running = await claimOne();
    expect(await enqueue(3, { key: 'a' })).toBe(false);
    await store.complete(running);

    const added = await database
      .em()
      .transactional((em) =>
        queue.enqueueMany(em, work, [
          { payload: { n: 4 }, key: 'a' },
          { payload: { n: 5 }, key: 'a' },
          { payload: { n: 6 }, key: 'b' },
          { payload: { n: 7 } },
          { payload: { n: 8 } },
        ]),
      );
    expect(added).toBe(4);
    expect((await jobs()).map(({ payload }) => payload)).toEqual([{ n: 1 }, { n: 4 }, { n: 6 }, { n: 7 }, { n: 8 }]);
  });

  it('gives every due job to one claim, the longest waiting first', async () => {
    await enqueue(1, { runAt: new Date(Date.now() + 60_000) });
    await enqueue(2, { runAt: new Date(Date.now() - 1000) });
    await enqueue(3, { runAt: new Date(Date.now() - 2000) });
    expect(await store.claim(['test.other'], false, 5)).toEqual([]);
    expect(await store.claim([work.name], false, 1)).toMatchObject([{ payload: { n: 3 }, attempt: 1 }]);
    const claims = await Promise.all([1, 2, 3].map(() => store.claim([work.name], false, 5)));
    expect(claims.flat().map(({ payload }) => payload)).toEqual([{ n: 2 }]);
  });

  it('keeps bulk jobs apart, so that their number does not matter to the others', async () => {
    const many = defineJob({ name: 'test.many', schema: work.schema, bulk: true });
    const names = [work.name, many.name];
    await database.em().transactional((em) => queue.enqueue(em, many, { n: 1 }));
    await enqueue(2);
    expect(await store.claim(names, false, 5)).toMatchObject([{ payload: { n: 2 }, bulk: false }]);
    expect(await store.claim(names, true, 5)).toMatchObject([{ payload: { n: 1 }, bulk: true }]);
  });

  it('takes back a job whose lease ran out and ignores the first worker from then on', async () => {
    await enqueue(1);
    const first = await claimOne();
    expect(await store.reclaimExpired()).toBe(0);
    expect(await store.renew(first)).toBe(true);

    await sql(database.em(), `update jobs set lease_until = now() - interval '1 second'`);
    expect(await store.reclaimExpired()).toBe(1);
    const second = await claimOne();
    expect(second).toMatchObject({ id: first.id, attempt: 2 });

    expect(await store.renew(first)).toBe(false);
    expect(await store.complete(first)).toBe(false);
    expect(await store.retry(first, new Error('late'), 0, true)).toBe(false);
    expect(await store.bury(first, new Error('late'))).toBe(false);
    expect(await jobs()).toMatchObject([{ state: 'running', leaseToken: second.leaseToken }]);
    expect(await store.complete(second)).toBe(true);
    expect(await jobs()).toMatchObject([{ state: 'done', leaseToken: null, leaseUntil: null, lastError: null }]);
  });

  it('purges old finished jobs and nothing else', async () => {
    for (const n of [1, 2, 3, 4]) await enqueue(n);
    await store.complete(await claimOne());
    await sql(database.em(), `update jobs set finished_at = now() - interval '8 days' where state = 'done'`);
    await store.complete(await claimOne());
    await store.bury(await claimOne(), new Error('gone\0'));
    await sql(database.em(), `update jobs set finished_at = now() - interval '8 days' where state = 'dead'`);

    expect(await store.purgeDone(7)).toBe(false);
    expect((await jobs()).map(({ state }) => state).sort()).toEqual(['dead', 'done', 'pending']);
  });

  it('knows how long the oldest due job waits', async () => {
    await enqueue(1, { runAt: new Date(Date.now() + 60_000) });
    expect(await store.oldestWaitMs()).toBe(0);
    await enqueue(2, { runAt: new Date(Date.now() - 600_000) });
    const waitMs = await store.oldestWaitMs();
    expect(waitMs).toBeGreaterThan(590_000);
    expect(waitMs).toBeLessThan(660_000);
  });
});
