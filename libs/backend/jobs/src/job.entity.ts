import type { JobState } from '@app/contracts';
import { defineEntity, type InferEntity, p } from '@mikro-orm/postgresql';

/** Rows are written by SQL in job-queue.ts and job-store.ts; the entity serves the admin list and migrations. */
export const Job = defineEntity({
  name: 'Job',
  tableName: 'jobs',
  properties: {
    id: p.uuid().primary(),
    name: p.text(),
    /** Bytewise order, so that the unique index also finds all jobs whose keys start alike. */
    key: p.text().collation('C').nullable(),
    payload: p.json().$type<unknown>(),
    state: p.text().$type<JobState>().default('pending'),
    attempts: p.integer().default(0),
    /** From the definition, at the time of `enqueue`. */
    bulk: p.boolean().default(false),
    runAt: p.datetime().defaultRaw('now()'),
    leaseToken: p.uuid().nullable(),
    leaseUntil: p.datetime().nullable(),
    lastError: p.text().nullable(),
    createdAt: p.datetime().defaultRaw('now()'),
    finishedAt: p.datetime().nullable(),
  },
  uniques: [{ properties: ['name', 'key'], where: 'finished_at is null' }],
  indexes: [
    { properties: ['bulk', 'runAt'], where: `state = 'pending'` },
    { properties: ['leaseUntil'], where: `state = 'running'` },
    { properties: ['finishedAt'], where: `state = 'done'` },
    { properties: ['state', 'id'] },
  ],
});
export type Job = InferEntity<typeof Job>;

export const jobsEntities = [Job];
