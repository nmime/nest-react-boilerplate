import { sql } from '@app/database';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';

/** A little more than the server allows a statement. Without it a database host that vanished stops the worker. */
const queryLimitMs = 35_000;
/** Longer than any pause of a healthy worker, which renews three times within it. */
export const leaseMs = 60_000;
const purgeBatch = 1000;
const maxErrorLength = 2000;

export interface ClaimedJob {
  id: string;
  name: string;
  payload: unknown;
  bulk: boolean;
  /** Number of this run, counting from 1. */
  attempt: number;
  leaseToken: string;
}

/**
 * State changes of the queue. The database clock decides about all times, and only the holder of the current lease
 * token can finish or prolong a job, so a worker that lost its lease changes nothing.
 */
@Injectable()
export class JobStore {
  constructor(private readonly em: EntityManager) {}

  /**
   * Takes up to `limit` due jobs of the given names, either bulk ones or the others. Workers that claim at the same
   * moment get different jobs.
   */
  claim(names: readonly string[], bulk: boolean, limit: number): Promise<ClaimedJob[]> {
    return this.query<ClaimedJob>(
      `with due as materialized (
         select id from jobs
         where state = 'pending' and bulk = ? and run_at <= now() and name in (?)
         order by run_at limit ? for update skip locked
       )
       update jobs
       set state = 'running', attempts = attempts + 1,
           lease_token = gen_random_uuid(), lease_until = now() + ? * interval '1 millisecond'
       from due where jobs.id = due.id
       returning jobs.id, name, payload, bulk, attempts as attempt, lease_token as "leaseToken"`,
      [bulk, names, limit, leaseMs],
    );
  }

  renew(job: ClaimedJob): Promise<boolean> {
    return this.change(job, `lease_until = now() + ? * interval '1 millisecond'`, [leaseMs]);
  }

  complete(job: ClaimedJob): Promise<boolean> {
    return this.release(job, `state = 'done', finished_at = now(), last_error = null`, []);
  }

  retry(job: ClaimedJob, error: Error, delayMs: number, countsAsAttempt: boolean): Promise<boolean> {
    return this.release(
      job,
      `state = 'pending', run_at = now() + ? * interval '1 millisecond', attempts = attempts - ?, last_error = ?`,
      [delayMs, countsAsAttempt ? 0 : 1, textOf(error)],
    );
  }

  bury(job: ClaimedJob, error: Error): Promise<boolean> {
    return this.release(job, `state = 'dead', finished_at = now(), last_error = ?`, [textOf(error)]);
  }

  /** Puts jobs of dead workers back into the queue. The lost run counts as an attempt; see JobWorker for the limit. */
  async reclaimExpired(): Promise<number> {
    const rows = await this.query(
      `update jobs
       set state = 'pending', run_at = now(), lease_token = null, lease_until = null, last_error = 'The worker disappeared'
       where state = 'running' and lease_until < now()
       returning id`,
    );
    return rows.length;
  }

  /** Deletes one batch of old finished jobs; returns true while there may be more. */
  async purgeDone(olderThanDays: number): Promise<boolean> {
    const rows = await this.query(
      `delete from jobs where id in (
         select id from jobs
         where state = 'done' and finished_at < now() - ? * interval '1 day'
         order by finished_at limit ? for update skip locked
       ) returning id`,
      [olderThanDays, purgeBatch],
    );
    return rows.length === purgeBatch;
  }

  /** How long the oldest due job has been waiting for a worker; 0 when none waits. */
  async oldestWaitMs(): Promise<number> {
    const [row] = await this.query<{ ms: number }>(
      `select coalesce(extract(epoch from now() - min(run_at)) * 1000, 0)::float8 as ms
       from jobs where state = 'pending' and run_at <= now()`,
    );
    return row?.ms ?? 0;
  }

  private release(job: ClaimedJob, assignments: string, params: readonly unknown[]): Promise<boolean> {
    return this.change(job, `${assignments}, lease_token = null, lease_until = null`, params);
  }

  /** False when the lease now belongs to another run. */
  private async change(job: ClaimedJob, assignments: string, params: readonly unknown[]): Promise<boolean> {
    const rows = await this.query(`update jobs set ${assignments} where id = ? and lease_token = ? returning id`, [
      ...params,
      job.id,
      job.leaseToken,
    ]);
    return rows.length > 0;
  }

  /**
   * A fork never sits in a caller's transaction: the queue's own bookkeeping commits statement by statement. After
   * the time limit the connection stays out of the pool until its query ends.
   */
  private query<Row extends object>(text: string, params?: readonly unknown[]): Promise<Row[]> {
    return sql<Row>(this.em.fork({ signal: AbortSignal.timeout(queryLimitMs) }), text, params);
  }
}

/** PostgreSQL text cannot hold NUL characters. */
const textOf = (error: Error) => `${error.name}: ${error.message}`.replaceAll('\0', '').slice(0, maxErrorLength);
