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
  readonly claim = vi.fn(async (_: string[], limit: number) => this.waiting.splice(0, limit));
  readonly renew = vi.fn(async () => true);
  readonly complete = vi.fn(async () => true);
  readonly retry = vi.fn(async () => true);
  readonly bury = vi.fn(async () => true);

  add(count: number) {
    for (let n = 1; n <= count; n++) {
      this.waiting.push({ id: `job-${n}`, name: work.name, payload: { n }, attempt: 1, leaseToken: `lease-${n}` });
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
  const start = (...handlers: JobHandler[]) => {
    const worker = new JobWorker(
      { getProviders: () => handlers.map((instance) => ({ instance })) } as unknown as DiscoveryService,
      store as unknown as JobStore,
      { withContext: (run: () => Promise<void>) => run() } as unknown as UnitOfWork,
      { JOBS_CONCURRENCY: 2 },
    );
    worker.onApplicationBootstrap();
    return worker;
  };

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
