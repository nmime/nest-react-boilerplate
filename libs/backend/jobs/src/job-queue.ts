import { newId, requireTransaction, sql } from '@app/database';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { encodePayload, type JobDefinition } from './job';

export interface EnqueueOptions {
  /** At most one unfinished job per name and key: while one waits or runs, another one is not added. */
  key?: string;
  /** Not before this moment; default now. */
  runAt?: Date;
}

@Injectable()
export class JobQueue {
  /**
   * Adds a job in the caller's transaction: it exists if, and only if, the business change commits. Returns false
   * when an unfinished job with the same key was already there.
   */
  async enqueue<S extends z.ZodType>(
    em: EntityManager,
    job: JobDefinition<S>,
    payload: z.input<S>,
    options: EnqueueOptions = {},
  ): Promise<boolean> {
    return (await this.enqueueMany(em, job, [{ payload, ...options }])) === 1;
  }

  /** The same for a batch, in one statement; returns how many were added. */
  async enqueueMany<S extends z.ZodType>(
    em: EntityManager,
    job: JobDefinition<S>,
    items: readonly (EnqueueOptions & { payload: z.input<S> })[],
  ): Promise<number> {
    requireTransaction(em, 'JobQueue');
    if (items.length === 0) return 0;
    const rows = items.map(({ payload, key = null, runAt = null }) => [
      newId(),
      job.name,
      key,
      encodePayload(job, payload),
      job.bulk,
      runAt,
    ]);
    const added = await sql(
      em,
      `insert into jobs (id, name, key, payload, bulk, run_at)
       values ${rows.map(() => '(?, ?, ?, ?::jsonb, ?, coalesce(?::timestamptz, now()))').join(', ')}
       on conflict (name, key) where finished_at is null do nothing
       returning id`,
      rows.flat(),
    );
    return added.length;
  }
}
