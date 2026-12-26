import type { UnitOfWork } from '@app/database';
import type { DiscoveryService } from '@nestjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { defineJob, type JobContext, JobHandler } from './job';
import { type ClaimedJob, type JobStore, leaseMs } from './job-store';
import { JobWorker } from './job-worker';

const work = defineJob({ name: 'test.work', schema: z.object({ n: z.number() }), timeoutMs: 600_000 });
type Payload = z.output<typeof work.schema>;

/** The queue without a database; the SQL behind it has its own integration spec. */
class FakeStore {
  waiting: ClaimedJob[] = [];
  readonly claim = vi.fn(async (_: string[], bulk: boolean, limit: number) => {
    const claimed = this.waiting.filter((job) => job.bulk === bulk).slice(0, limit);
    this.waiting = this.waiting.filter((job) => !claimed.includes(job));
    return claimed;
  });
  readonly renew = vi.fn(async () => true);
  readonly complete = vi.fn(async () => true);
  readonly retry = vi.fn(async () => true);
  readonly bury = vi.fn(async () => true);

  add(count: number, { bulk = false, from = 1 } = {}) {
    for (let n = from; n < from + count; n++) {
      const id = `job-${n}`;
      this.waiting.push({ id, name: work.name, payload: { n }, bulk, attempt: 1, leaseToken: `lease-${n}` });
    }
  }
}

describe('JobWorker', () => {
  const store = new FakeStore();
  const handle = vi.fn<(payload: Payload, context: JobContext) => Promise<void>>();

  class WorkHandler extends JobHandler<typeof work> {
    readonly job = work;
    handle(payload: Payload, context: JobContext) {
      return handle(payload, context);
    }
  }
  const startWith = (slots: number, ...handlers: JobHandler[]) => {
    const worker = new JobWorker(
      { getProviders: () => handlers.map((instance) => ({ instance })) } as unknown as DiscoveryService,
      store as unknown as JobStore,
      { withContext: (run: () => Promise<void>) => run() } as unknown as UnitOfWork,
      { JOBS_CONCURRENCY: slots },
    );
    worker.onApplicationBootstrap();
    return worker;
  };
  const start = (...handlers: JobHandler[]) => startWith(2, ...handlers);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    store.waiting = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs no more jobs at a time than allowed and takes the next one as soon as one ends', async () => {
    const ends: (() => void)[] = [];
    handle.mockImplementation(() => new Promise((resolve) => ends.push(resolve)));
    store.add(3);
    const worker = start(new WorkHandler());
    await vi.advanceTimersByTimeAsync(0);
    expect(handle).toHaveBeenCalledTimes(2);

    ends[0]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(handle).toHaveBeenCalledTimes(3);
    ends.forEach((end) => end());
    await worker.beforeApplicationShutdown();
    expect(store.complete).toHaveBeenCalledTimes(3);
  });

  it('takes other jobs before bulk ones and never fills the last slot with these', async () => {
    const ends = new Map<number, () => void>();
    handle.mockImplementation(({ n }) => new Promise((resolve) => ends.set(n, resolve)));
    const started = () => handle.mock.calls.map(([{ n }]) => n);
    store.add(4, { bulk: true });
    store.add(1, { from: 5 });
    const worker = startWith(3, new WorkHandler());
    await vi.advanceTimersByTimeAsync(0);
    expect(started()).toEqual([5, 1, 2]);

    ends.get(5)?.();
    await vi.advanceTimersByTimeAsync(5000);
    expect(started()).toEqual([5, 1, 2]);
    store.add(1, { from: 6 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(started()).toEqual([5, 1, 2, 6]);

    ends.get(1)?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(started()).toEqual([5, 1, 2, 6, 3]);
    handle.mockResolvedValue();
    ends.forEach((end) => end());
    await worker.beforeApplicationShutdown();
  });

  it('runs bulk jobs also with a single slot', async () => {
    handle.mockResolvedValue();
    store.add(2, { bulk: true });
    const worker = startWith(1, new WorkHandler());
    await vi.advanceTimersByTimeAsync(0);
    expect(store.complete).toHaveBeenCalledTimes(2);
    await worker.beforeApplicationShutdown();
  });

  it('keeps polling after the database was away', async () => {
    handle.mockResolvedValue();
    store.claim.mockRejectedValueOnce(new Error('connection refused'));
    store.add(1);
    const worker = start(new WorkHandler());
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.complete).toHaveBeenCalledOnce();
    await worker.beforeApplicationShutdown();
  });

  it('renews the lease of a long job and reports nothing once the lease is lost', async () => {
    let signal: AbortSignal | undefined;
    handle.mockImplementation((_, context) => {
      signal = context.signal;
      return new Promise(() => undefined);
    });
    store.add(1);
    const worker = start(new WorkHandler());
    await vi.advanceTimersByTimeAsync(leaseMs);
    expect(store.renew).toHaveBeenCalledTimes(3);
    expect(signal?.aborted).toBe(false);

    store.renew.mockResolvedValueOnce(false);
    await vi.advanceTimersByTimeAsync(leaseMs / 3);
    expect(signal?.aborted).toBe(true);
    await worker.beforeApplicationShutdown();
    for (const report of [store.complete, store.retry, store.bury]) expect(report).not.toHaveBeenCalled();
  });

  it('hands back what does not end within the shutdown limit', async () => {
    handle.mockReturnValue(new Promise(() => undefined));
    store.add(1);
    const worker = start(new WorkHandler());
    await vi.advanceTimersByTimeAsync(0);
    const stopped = worker.beforeApplicationShutdown();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(store.retry).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    await stopped;
    expect(store.retry).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'job-1' }),
      expect.any(Error),
      0,
      false,
    );
  });

  it('refuses two handlers for one job', () => {
    expect(() => start(new WorkHandler(), new WorkHandler())).toThrow('test.work');
  });
});
