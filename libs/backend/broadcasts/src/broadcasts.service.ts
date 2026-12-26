import { AuditLog } from '@app/audit';
import type { broadcastsApi, InputOf } from '@app/contracts';
import { conflict, notFound } from '@app/core';
import { idFromCursor, newId, sql, UnitOfWork } from '@app/database';
import { JobQueue } from '@app/jobs';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { Broadcast } from './broadcast.entity';
import { deliverJob, fanOutJob } from './jobs';

type Content = InputOf<typeof broadcastsApi.create>['body'];
type ListQuery = InputOf<typeof broadcastsApi.list>['query'];

/** draft -> sending -> sent or canceled. Only a draft can be changed or removed. */
@Injectable()
export class BroadcastsService {
  constructor(
    private readonly em: EntityManager,
    private readonly unitOfWork: UnitOfWork,
    private readonly jobs: JobQueue,
    private readonly audit: AuditLog,
  ) {}

  /** Up to `limit + 1` rows; the extra one says that there is more. */
  list({ cursor, limit, status }: ListQuery): Promise<Broadcast[]> {
    const before = idFromCursor(cursor);
    return this.em.find(
      Broadcast,
      { ...(before && { id: { $lt: before } }), ...(status && { status }) },
      { orderBy: { id: 'desc' }, limit: limit + 1 },
    );
  }

  async get(id: string, em = this.em): Promise<Broadcast> {
    const broadcast = await em.findOne(Broadcast, { id });
    if (!broadcast) throw notFound();
    return broadcast;
  }

  async create(content: Content, createdBy: string): Promise<Broadcast> {
    const id = newId();
    await this.em.insert(Broadcast, { id, createdBy, ...columnsOf(content) });
    return this.get(id);
  }

  update(id: string, content: Content): Promise<Broadcast> {
    return this.change(this.em, id, 'draft', columnsOf(content));
  }

  async remove(id: string): Promise<void> {
    if (await this.em.nativeDelete(Broadcast, { id, status: 'draft' })) return;
    await this.refuse(this.em, id);
  }

  send(id: string, actorId: string): Promise<Broadcast> {
    return this.unitOfWork.run(async (em) => {
      const broadcast = await this.change(em, id, 'draft', { status: 'sending', startedAt: new Date() });
      await this.jobs.enqueue(em, fanOutJob, { broadcastId: id }, { key: id });
      const { title, channels, audienceLocale } = broadcast;
      const after = { title, channels, locale: audienceLocale ?? null };
      await this.audit.record(em, { actorId, action: 'broadcast.sent', targetType: 'broadcast', targetId: id, after });
      return broadcast;
    });
  }

  /** The fan-out and deliveries that are running look at the status before each step. */
  cancel(id: string, actorId: string): Promise<Broadcast> {
    return this.unitOfWork.run(async (em) => {
      const broadcast = await this.change(em, id, 'sending', { status: 'canceled', finishedAt: new Date() });
      await sql(
        em,
        `delete from jobs where id in (
           select id from jobs where name = ? and key like ? and finished_at is null and state = 'pending'
           for update skip locked
         )`,
        [deliverJob.name, `${id}:%`],
      );
      const { total, delivered, failed } = broadcast;
      const after = { total, delivered, failed };
      await this.audit.record(em, {
        actorId,
        action: 'broadcast.canceled',
        targetType: 'broadcast',
        targetId: id,
        after,
      });
      return broadcast;
    });
  }

  /** One conditional statement, so of two administrators who act at the same moment only one succeeds. */
  private async change(em: EntityManager, id: string, from: Broadcast['status'], values: Partial<Broadcast>) {
    const changed = await em.nativeUpdate(Broadcast, { id, status: from }, { ...values, updatedAt: new Date() });
    return changed ? this.get(id, em) : this.refuse(em, id);
  }

  private async refuse(em: EntityManager, id: string): Promise<never> {
    await this.get(id, em);
    throw conflict(undefined, 'broadcast_not_editable');
  }
}

const columnsOf = ({ title, body, channels, audience }: Content) => ({
  title,
  body,
  channels,
  audienceLocale: audience.locale,
});
