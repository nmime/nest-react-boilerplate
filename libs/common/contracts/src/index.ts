import { auditApi } from './audit.api';
import { authApi } from './auth.api';
import { broadcastsApi } from './broadcasts.api';
import type { Endpoint } from './endpoint';
import { jobsApi } from './jobs.api';
import { meApi } from './me.api';
import { notesApi } from './notes.api';
import { usersApi } from './users.api';

export * from './audit.api';
export * from './auth.api';
export * from './broadcasts.api';
export * from './endpoint';
export * from './fields';
export * from './jobs.api';
export * from './me.api';
export * from './notes.api';
export * from './openapi';
export * from './pagination';
export * from './permissions';
export * from './problem';
export * from './product';
export * from './users.api';

/** Every endpoint of the API, for the reference and for checks. Add a new feature's object here. */
export const allEndpoints: readonly Endpoint[] = [
  authApi,
  meApi,
  notesApi,
  usersApi,
  auditApi,
  jobsApi,
  broadcastsApi,
].flatMap((api): Endpoint[] => Object.values(api));
