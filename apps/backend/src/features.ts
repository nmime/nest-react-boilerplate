import { AuditModule, auditEntities } from '@app/audit';
import { AuthModule, authEntities, AuthWorkerModule } from '@app/auth';
import { BroadcastsModule, broadcastsEntities, BroadcastsWorkerModule } from '@app/broadcasts';
import { jobsEntities, JobsModule, JobsWorkerModule } from '@app/jobs';
import { notesEntities, NotesModule } from '@app/notes';
import { NotificationsWorkerModule } from '@app/notifications';

// The one place that knows every feature. A new feature adds a line to each list it has something for.

/** Tables. Every process and `migration:new` get all of them. */
export const entities = [...authEntities, ...jobsEntities, ...auditEntities, ...broadcastsEntities, ...notesEntities];

/** Controllers and the services behind them: the API process. */
export const apiModules = [AuthModule, JobsModule, AuditModule, BroadcastsModule, NotesModule];

/** Job handlers and periodic tasks: the worker process. */
export const workerModules = [JobsWorkerModule, AuthWorkerModule, NotificationsWorkerModule, BroadcastsWorkerModule];
