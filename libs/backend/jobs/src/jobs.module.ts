import { AuditModule } from '@app/audit';
import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { jobsConfig } from './config';
import { JobQueue } from './job-queue';
import { JobStore } from './job-store';
import { JobWorker } from './job-worker';
import { JobsController } from './jobs.controller';
import { PurgeJobsTask, ReclaimJobsTask, WatchBacklogTask } from './jobs.tasks';

/** Import it wherever jobs are enqueued. */
@Module({ imports: [AuditModule], controllers: [JobsController], providers: [JobQueue], exports: [JobQueue] })
export class JobsModule {}

/** Import once, in the worker process. Finds every `JobHandler` among the providers of that process. */
@Module({
  imports: [DiscoveryModule],
  providers: [jobsConfig.provider, JobStore, JobWorker, ReclaimJobsTask, PurgeJobsTask, WatchBacklogTask],
})
export class JobsWorkerModule {}
