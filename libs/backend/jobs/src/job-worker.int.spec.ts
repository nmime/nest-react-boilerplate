import { setTimeout as sleep } from 'node:timers/promises';
import { CoreModule } from '@app/core';
import { DatabaseModule, sql } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { defineJob, type JobContext, JobHandler, PermanentFailure, RetryLater } from './job';
import { Job, jobsEntities } from './job.entity';
import { JobQueue } from './job-queue';
import { JobsWorkerModule } from './jobs.module';

const work = defineJob({ name: 'test.work', schema: z.object({ n: z.number() }), maxAttempts: 2, timeoutMs: 1000 });
type Payload = z.output<typeof work.schema>;

const handle = vi.fn<(payload: Payload, context: JobContext, em: EntityManager) => Promise<void>>();
const dead = vi.fn<(payload: Payload, error: Error) => void>();

@Injectable()
class WorkHandler extends JobHandler<typeof work> {
  readonly job = work;
  constructor(private readonly em: EntityManager) {
    super();
  }
  handle(payload: Payload, context: JobContext) {
    return handle(payload, context, this.em);
  }
  override async onDead(payload: Payload, error: Error) {
    dead(payload, error);
  }
}

describe('JobWorker', () => {
  const queue = new JobQueue();
  let database: TestDatabase;
  let workers: TestingModule[] = [];

  beforeAll(async () => {
    database = await createTestDatabase({ entities: jobsEntities });
  });
  beforeEach(() => {
    vi.resetAllMocks();
  });
  afterEach(async () => {
    await stopWorkers();
    await database.clear();
  });
  afterAll(() => database?.close());

  async function startWorker() {
    const worker = await Test.createTestingModule({
      imports: [
        CoreModule.forRoot({ name: 'test' }),
        DatabaseModule.forRoot({ entities: jobsEntities }),
        JobsWorkerModule,
      ],
      providers: [WorkHandler],
    }).compile();
    workers.push(worker);
    await worker.init();
  }
  async function stopWorkers() {
    await Promise.all(workers.map((worker) => worker.close()));
    workers = [];
  }
  const enqueue = (...numbers: number[]) =>
    database.em().transactional((em) =>
      queue.enqueueMany(
        em,
        work,
        numbers.map((n) => ({ payload: { n } })),
      ),
    );
  const job = () => database.em().findOneOrFail(Job, { name: work.name });
  const untilJob = (expected: object) => expect.poll(job, { timeout: 10_000 }).toMatchObject(expected);
  const makeDue = () => sql(database.em(), 'update jobs set run_at = now()');

  it('runs every job once, however many workers there are', async () => {
    handle.mockImplementation(() => sleep(5));
    const numbers = Array.from({ length: 60 }, (_, n) => n);
    await enqueue(...numbers);
    await Promise.all([startWorker(), startWorker()]);

    const done = () => database.em().count(Job, { state: 'done' });
    await expect.poll(done, { timeout: 15_000 }).toBe(numbers.length);
    expect(handle.mock.calls.map(([{ n }]) => n).sort((a, b) => a - b)).toEqual(numbers);
  });

  it('gives the handler an EntityManager of its own', async () => {
    handle.mockImplementation(async (_, __, em) => {
      await em.findOneOrFail(Job, { name: work.name });
    });
    await enqueue(1);
    await startWorker();
    await untilJob({ state: 'done', attempts: 1, lastError: null });
  });

  it('tries again later, then gives up and says so', async () => {
    handle.mockRejectedValue(new Error('boom'));
    await enqueue(7);
    await startWorker();
    await untilJob({ state: 'pending', attempts: 1, lastError: 'Error: boom', leaseToken: null });
    const delay = (await job()).runAt.getTime() - Date.now();
    expect(delay).toBeGreaterThan(500);
    expect(delay).toBeLessThanOrEqual(5500);
    expect(dead).not.toHaveBeenCalled();

    await makeDue();
    await untilJob({ state: 'dead', attempts: 2 });
    expect((await job()).finishedAt).toBeInstanceOf(Date);
    expect(dead).toHaveBeenCalledExactlyOnceWith({ n: 7 }, new Error('boom'));
  });

  it('buries a permanent failure at once', async () => {
    handle.mockRejectedValue(new PermanentFailure('no such chat'));
    await enqueue(1);
    await startWorker();
    await untilJob({ state: 'dead', attempts: 1, lastError: 'PermanentFailure: no such chat' });
  });

  it('waits as long as the handler asks and does not count the attempt', async () => {
    handle.mockRejectedValue(new RetryLater(90_000));
    await enqueue(1);
    await startWorker();
    await untilJob({ state: 'pending', attempts: 0, lastError: expect.stringContaining('RetryLater') });
    expect((await job()).runAt.getTime() - Date.now()).toBeGreaterThan(80_000);
  });

  it('gives up waiting for a handler that ignores its signal', async () => {
    let signal: AbortSignal | undefined;
    handle.mockImplementation((_, context) => {
      signal = context.signal;
      return new Promise(() => undefined);
    });
    await enqueue(1);
    await startWorker();
    await untilJob({ state: 'pending', attempts: 1, lastError: 'Error: No result after 1000 ms' });
    expect(signal?.aborted).toBe(true);
  });

  it('does not start a job again that keeps killing its worker', async () => {
    await enqueue(1);
    await sql(database.em(), 'update jobs set attempts = 2');
    await startWorker();
    await untilJob({ state: 'dead', lastError: expect.stringContaining('disappeared') });
    expect(handle).not.toHaveBeenCalled();
    expect(dead).toHaveBeenCalledOnce();
  });

  it('lets a running job end before the process stops', async () => {
    handle.mockImplementation(() => sleep(500));
    await enqueue(1);
    await startWorker();
    await expect.poll(() => handle.mock.calls.length).toBe(1);
    await stopWorkers();
    expect(await job()).toMatchObject({ state: 'done' });
  });
});
