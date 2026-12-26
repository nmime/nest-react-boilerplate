import { type BeforeApplicationShutdown, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { requestContext } from './request-context';

const shutdownLimitMs = 20_000;

/**
 * Work that repeats while the process lives: the first run starts right after boot, the next one `everyMs`
 * after the previous one ended, so runs never overlap. Every replica runs it; use `Redis.withLock` for work
 * that only one may do. Long runs should stop when `signal` aborts.
 */
export abstract class PeriodicTask implements OnApplicationBootstrap, BeforeApplicationShutdown {
  abstract readonly name: string;
  abstract readonly everyMs: number;
  private readonly stopping = new AbortController();
  private loop: Promise<void> = Promise.resolve();

  protected abstract run(signal: AbortSignal): Promise<void>;

  onApplicationBootstrap(): void {
    this.loop = requestContext.detached(() => this.repeat(this.stopping.signal));
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopping.abort();
    const finished = new AbortController();
    void this.loop.then(() => finished.abort());
    await pause(shutdownLimitMs, finished.signal);
    if (!finished.signal.aborted) new Logger(this.name).warn(`Gave up on a run after ${shutdownLimitMs} ms`);
  }

  private async repeat(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      // Each run gets a context of its own: nothing it opens (trace, transaction) reaches the timer or the next run.
      await requestContext.detached(async () => {
        try {
          await this.run(signal);
        } catch (error) {
          if (!signal.aborted) new Logger(this.name).error('Run failed', error);
        }
      });
      await pause(this.everyMs, signal);
    }
  }
}

/** Waits, or returns as soon as the signal aborts. */
async function pause(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  const { promise, resolve } = Promise.withResolvers<void>();
  const stop = () => resolve();
  const timer = setTimeout(stop, ms);
  signal.addEventListener('abort', stop);
  await promise;
  clearTimeout(timer);
  signal.removeEventListener('abort', stop);
}
