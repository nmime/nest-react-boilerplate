import { PeriodicTask } from '@app/core';
import { Injectable, Logger } from '@nestjs/common';
import { JobStore } from './job-store';

const keepDoneDays = 7;
const acceptableWaitMs = 5 * 60_000;

@Injectable()
export class ReclaimJobsTask extends PeriodicTask {
  readonly name = 'jobs.reclaim';
  readonly everyMs = 10_000;
  private readonly logger = new Logger(this.name);

  constructor(private readonly store: JobStore) {
    super();
  }

  protected async run(): Promise<void> {
    const count = await this.store.reclaimExpired();
    if (count > 0) this.logger.warn(`Took back ${count} jobs of workers that disappeared`);
  }
}

/** Dead jobs stay until an administrator looks at them. */
@Injectable()
export class PurgeJobsTask extends PeriodicTask {
  readonly name = 'jobs.purge';
  readonly everyMs = 3_600_000;

  constructor(private readonly store: JobStore) {
    super();
  }

  protected async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted && (await this.store.purgeDone(keepDoneDays)));
  }
}

/** The one signal that background work as a whole is stuck or too slow; alert on this line. */
@Injectable()
export class WatchBacklogTask extends PeriodicTask {
  readonly name = 'jobs.backlog';
  readonly everyMs = 60_000;
  private readonly logger = new Logger(this.name);

  constructor(private readonly store: JobStore) {
    super();
  }

  protected async run(): Promise<void> {
    const waitMs = await this.store.oldestWaitMs();
    if (waitMs > acceptableWaitMs) {
      this.logger.warn(`Jobs are late: the oldest one has waited for ${Math.round(waitMs / 1000)} s`);
    }
  }
}
