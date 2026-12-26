import { type InputOf, type Job as JobView, type JobState, jobsApi, jobStates } from '@app/contracts';
import { AuditLog } from '@app/audit';
import { conflict, CurrentUser, Input, notFound, type Principal, Route } from '@app/core';
import { idFromCursor, pageById, sql, UnitOfWork } from '@app/database';
import { EntityManager } from '@mikro-orm/postgresql';
import { Controller } from '@nestjs/common';
import { Job } from './job.entity';

type JobRow = Pick<Job, keyof JobView>;

@Controller()
export class JobsController {
  constructor(
    private readonly em: EntityManager,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLog,
  ) {}

  @Route(jobsApi.list)
  async list(@Input() { query: { cursor, limit, state, name } }: InputOf<typeof jobsApi.list>) {
    const before = idFromCursor(cursor);
    const rows = await this.em.find(
      Job,
      { ...(before && { id: { $lt: before } }), ...(state && { state }), ...(name && { name }) },
      { orderBy: { id: 'desc' }, limit: limit + 1, exclude: ['payload'] },
    );
    return pageById(rows, limit, toView);
  }

  /** One scan of a table that keeps a week of history. */
  @Route(jobsApi.stats)
  async stats() {
    const rows = await sql<{ state: JobState; name: string; count: number }>(
      this.em,
      'select state, name, count(*)::int as count from jobs group by state, name order by name',
    );
    const byState = Object.fromEntries(jobStates.map((state) => [state, 0])) as Record<JobState, number>;
    for (const { state, count } of rows) byState[state] += count;
    return { byState, names: [...new Set(rows.map(({ name }) => name))] };
  }

  /** Starts the count of attempts anew. Answers 409 as well when a newer job with the same key is waiting. */
  @Route(jobsApi.retry)
  retry(@Input() { params: { id } }: InputOf<typeof jobsApi.retry>, @CurrentUser() { userId }: Principal) {
    return this.unitOfWork.run(async (em) => {
      const [revived] = await sql(
        em,
        `update jobs set state = 'pending', attempts = 0, run_at = now(), finished_at = null
         where id = ? and state = 'dead' returning id`,
        [id],
      );
      const job = await em.findOne(Job, { id }, { exclude: ['payload'] });
      if (!job) throw notFound();
      if (!revived) throw conflict(undefined, 'job_not_retryable');
      await this.audit.record(em, { actorId: userId, action: 'job.retried', targetType: 'job', targetId: id });
      return toView(job);
    });
  }
}

const toView = ({ id, name, key, state, attempts, runAt, lastError, createdAt, finishedAt }: JobRow) => ({
  id,
  name,
  key: key ?? null,
  state,
  attempts,
  runAt,
  lastError: lastError ?? null,
  createdAt,
  finishedAt: finishedAt ?? null,
});
