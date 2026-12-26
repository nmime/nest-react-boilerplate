import { z } from 'zod';
import { endpoint } from './endpoint';
import { idSchema, isoDate, textSchema } from './fields';
import { page, pageQuery } from './pagination';

export const jobStates = ['pending', 'running', 'done', 'dead'] as const;
export const jobStateSchema = z.enum(jobStates);
export type JobState = z.output<typeof jobStateSchema>;

/** The payload is left out on purpose: it may hold addresses and one-time links. */
export const jobSchema = z.object({
  id: idSchema,
  name: z.string(),
  key: z.string().nullable(),
  state: jobStateSchema,
  attempts: z.number().int(),
  runAt: isoDate,
  lastError: z.string().nullable(),
  createdAt: isoDate,
  finishedAt: isoDate.nullable(),
});
export type Job = z.output<typeof jobSchema>;

export const jobsApi = {
  list: endpoint({
    method: 'GET',
    path: '/api/admin/jobs',
    access: 'jobs:read',
    summary: 'Background jobs, newest first',
    query: pageQuery.extend({ state: jobStateSchema.optional(), name: textSchema().trim().max(100).optional() }),
    response: page(jobSchema),
  }),
  stats: endpoint({
    method: 'GET',
    path: '/api/admin/jobs/stats',
    access: 'jobs:read',
    summary: 'Number of jobs in each state, and the known job names',
    response: z.object({ byState: z.record(jobStateSchema, z.number().int()), names: z.array(z.string()) }),
  }),
  retry: endpoint({
    method: 'POST',
    path: '/api/admin/jobs/:id/retry',
    access: 'jobs:write',
    summary: 'Run a dead job again',
    params: z.object({ id: idSchema }),
    response: jobSchema,
  }),
};
