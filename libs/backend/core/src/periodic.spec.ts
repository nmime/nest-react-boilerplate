import { AsyncLocalStorage } from 'node:async_hooks';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PeriodicTask } from './periodic';
import { requestContext } from './request-context';

class SampleTask extends PeriodicTask {
  readonly name = 'sample';
  readonly everyMs = 100;
  constructor(protected readonly run: (signal: AbortSignal) => Promise<void>) {
    super();
  }
}

describe('PeriodicTask', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for a run to end before it starts the next one', async () => {
    let active = 0;
    let most = 0;
    const run = vi.fn(async () => {
      most = Math.max(most, ++active);
      await new Promise((resolve) => setTimeout(resolve, 250));
      active -= 1;
    });
    const task = new SampleTask(run);
    task.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(1000);
    expect([run.mock.calls.length, most]).toEqual([3, 1]);
    const stopped = task.beforeApplicationShutdown();
    await vi.advanceTimersByTimeAsync(250);
    await stopped;
  });

  it('logs a failed run and goes on', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const run = vi.fn().mockRejectedValueOnce(new Error('first')).mockResolvedValue(undefined);
    const task = new SampleTask(run);
    task.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(100);
    expect(run).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledExactlyOnceWith('Run failed', expect.objectContaining({ message: 'first' }));
    await task.beforeApplicationShutdown();
  });

  it('starts every run outside the context that created it, under an id of its own', async () => {
    const caller = new AsyncLocalStorage<string>();
    const seen: unknown[] = [];
    const task = new SampleTask(async () => {
      seen.push([caller.getStore(), requestContext.current()?.requestId]);
      caller.enterWith('left behind by a run');
    });
    caller.run('request', () => requestContext.run({ requestId: 'request-1' }, () => task.onApplicationBootstrap()));
    await vi.advanceTimersByTimeAsync(100);
    expect(seen).toEqual([
      [undefined, expect.stringMatching(/^[\da-f-]{36}$/)],
      [undefined, expect.stringMatching(/^[\da-f-]{36}$/)],
    ]);
    expect(new Set(seen.map(String)).size).toBe(2);
    await task.beforeApplicationShutdown();
  });

  it('aborts and awaits the running work on shutdown, and never runs again', async () => {
    const finished: string[] = [];
    const run = vi.fn(async (signal: AbortSignal) => {
      await new Promise((resolve) => signal.addEventListener('abort', resolve));
      await new Promise((resolve) => setTimeout(resolve, 500));
      finished.push('run');
    });
    const task = new SampleTask(run);
    task.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(10);
    const stopped = task.beforeApplicationShutdown().then(() => finished.push('shutdown'));
    await vi.advanceTimersByTimeAsync(500);
    await stopped;
    await vi.advanceTimersByTimeAsync(1000);
    expect(finished).toEqual(['run', 'shutdown']);
    expect(run).toHaveBeenCalledOnce();
  });

  it('gives up on stuck work after 20 seconds', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const task = new SampleTask(() => new Promise(() => {}));
    task.onApplicationBootstrap();
    const stopped = task.beforeApplicationShutdown();
    await vi.advanceTimersByTimeAsync(20_000);
    await stopped;
    expect(warn).toHaveBeenCalledOnce();
  });
});
