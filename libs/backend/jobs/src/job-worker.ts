import { requestContext } from '@app/core';
import { UnitOfWork } from '@app/database';
import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { type JobsConfig, jobsConfig } from './config';
import { decodePayload, JobHandler, PermanentFailure } from './job';
import { type ClaimedJob, JobStore, leaseMs } from './job-store';
import { LeaseLost, verdictOn, WorkerStopping } from './retry-policy';

const pollMs = 1000;
/** Below the 30 seconds Kubernetes waits before it kills a pod. */
const shutdownLimitMs = 20_000;

/**
 * Runs the jobs whose handlers are providers of this process, several at a time. It claims again as soon as a job
 * ends, so a queue drains without pauses, and looks for new jobs every second otherwise.
 */
@Injectable()
export class JobWorker implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(JobWorker.name);
  private readonly handlers = new Map<string, JobHandler>();
  private readonly active = new Set<Promise<void>>();
  private activeBulk = 0;
  private readonly stopping = new AbortController();
  private readonly killing = new AbortController();
  private wake = Promise.withResolvers<void>();
  private loop: Promise<void> = Promise.resolve();

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly store: JobStore,
    private readonly unitOfWork: UnitOfWork,
    @Inject(jobsConfig.token) private readonly config: JobsConfig,
  ) {}

  onApplicationBootstrap(): void {
    for (const { instance } of this.discovery.getProviders()) {
      if (!(instance instanceof JobHandler) || this.handlers.get(instance.job.name) === instance) continue;
      if (this.handlers.has(instance.job.name)) throw new Error(`Two handlers for job "${instance.job.name}"`);
      this.handlers.set(instance.job.name, instance);
    }
    if (this.handlers.size > 0) this.loop = requestContext.detached(() => this.poll());
  }

  /** Running jobs may end; the ones that do not end in time go back to the queue for another worker. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stopping.abort();
    this.wake.resolve();
    const timer = setTimeout(() => this.killing.abort(new WorkerStopping()), shutdownLimitMs);
    await this.loop;
    await Promise.all(this.active);
    clearTimeout(timer);
  }

  private async poll(): Promise<void> {
    const names = [...this.handlers.keys()];
    while (!this.stopping.signal.aborted) {
      this.wake = Promise.withResolvers();
      try {
        await this.claim(names);
      } catch (error) {
        this.logger.error('Could not claim jobs', error);
      }
      const timer = setTimeout(this.wake.resolve, pollMs);
      await this.wake.promise;
      clearTimeout(timer);
    }
  }

  /** Bulk jobs fill what the others leave, except for the last slot: there the next urgent job starts at once. */
  private async claim(names: readonly string[]): Promise<void> {
    const slots = this.config.JOBS_CONCURRENCY;
    const take = async (bulk: boolean, limit: number) => {
      if (limit < 1) return;
      for (const job of await this.store.claim(names, bulk, limit)) this.start(job);
    };
    await take(false, slots - this.active.size);
    await take(true, Math.min(slots - this.active.size, Math.max(1, slots - 1) - this.activeBulk));
  }

  private start(job: ClaimedJob): void {
    if (job.bulk) this.activeBulk += 1;
    const run = requestContext
      .detached(() => this.run(job))
      .catch((error: unknown) => {
        // The lease runs out and the job starts again.
        this.logger.error(`Could not record the result of ${label(job)}`, error);
      })
      .finally(() => {
        this.active.delete(run);
        if (job.bulk) this.activeBulk -= 1;
        this.wake.resolve();
      });
    this.active.add(run);
  }

  private async run(job: ClaimedJob): Promise<void> {
    const handler = this.handlers.get(job.name);
    if (!handler) return;
    const { maxAttempts } = handler.job;
    const lease = new AbortController();
    const renewal = setInterval(() => void this.renew(job, lease), leaseMs / 3);
    try {
      const failure = await this.attempt(handler, job, lease.signal);
      if (!failure) {
        this.warnIfRefused(job, await this.store.complete(job));
        return;
      }
      const verdict = verdictOn(failure.reason, job.attempt, maxAttempts);
      if (verdict.kind === 'abandon') {
        this.warnIfRefused(job, false);
      } else if (verdict.kind === 'dead') {
        this.logger.error(`Gave up on ${label(job)}`, verdict.error);
        await this.notifyDead(handler, job, verdict.error);
        this.warnIfRefused(job, await this.store.bury(job, verdict.error));
      } else {
        const { error, delayMs, countsAsAttempt } = verdict;
        this.logger.warn(`${label(job)} runs again in ${delayMs} ms: ${error.message}`);
        this.warnIfRefused(job, await this.store.retry(job, error, delayMs, countsAsAttempt));
      }
    } finally {
      clearInterval(renewal);
    }
  }

  /** Undefined after success. A handler that ignores its signal is left behind when the time is up. */
  private async attempt(
    handler: JobHandler,
    job: ClaimedJob,
    lease: AbortSignal,
  ): Promise<{ reason: unknown } | undefined> {
    const { maxAttempts, timeoutMs } = handler.job;
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(new Error(`No result after ${timeoutMs} ms`)), timeoutMs);
    const signal = AbortSignal.any([lease, timeout.signal, this.killing.signal]);
    try {
      // Only a job that takes its worker down with it gets here: a failure of the last attempt is dead already.
      if (job.attempt > maxAttempts) throw new PermanentFailure('The worker disappeared during the last attempt');
      const payload = decodePayload(handler.job, job.payload);
      const context = { id: job.id, attempt: job.attempt, signal };
      await untilAborted(
        this.unitOfWork.withContext(() => handler.handle(payload, context)),
        signal,
      );
      return undefined;
    } catch (error) {
      return { reason: signal.aborted ? signal.reason : error };
    } finally {
      clearTimeout(timer);
    }
  }

  private async notifyDead(handler: JobHandler, job: ClaimedJob, error: Error): Promise<void> {
    if (!handler.onDead) return;
    const parsed = handler.job.schema.safeParse(job.payload);
    if (!parsed.success) return;
    const signal = AbortSignal.any([AbortSignal.timeout(handler.job.timeoutMs), this.killing.signal]);
    await untilAborted(
      this.unitOfWork.withContext(async () => handler.onDead?.(parsed.data, error)),
      signal,
    );
  }

  private async renew(job: ClaimedJob, lease: AbortController): Promise<void> {
    try {
      if (!(await this.store.renew(job))) lease.abort(new LeaseLost());
    } catch (error) {
      this.logger.warn(`Could not renew the lease of ${label(job)}`, error);
    }
  }

  private warnIfRefused(job: ClaimedJob, accepted: boolean): void {
    if (!accepted) this.logger.warn(`Another worker took over ${label(job)}; its result here is ignored`);
  }
}

const label = (job: ClaimedJob) => `job ${job.name} ${job.id}`;

async function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  const { promise: aborted, reject } = Promise.withResolvers<never>();
  const onAbort = () => reject(signal.reason);
  if (signal.aborted) onAbort();
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
