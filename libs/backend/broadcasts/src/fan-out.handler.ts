import type { BroadcastChannel } from '@app/contracts';
import { sql, UnitOfWork } from '@app/database';
import { type JobContext, JobHandler, JobQueue } from '@app/jobs';
import { type EntityManager, LockMode } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { Broadcast, endOfUsers, finishWhenSettled } from './broadcast.entity';
import { deliverJob, deliveryKey, fanOutJob } from './jobs';

const chunkSize = 500;
/** Deliveries become due at this pace, so the queue stays short and a password e-mail does not wait behind them. */
const deliveriesPerSecond = 25;
const beforeAllUsers = '00000000-0000-0000-0000-000000000000';

type Recipient = { id: string } & Record<BroadcastChannel, boolean>;

/**
 * Creates one delivery per account and channel. Each chunk commits together with the cursor behind it, so a repeated
 * run creates nothing twice.
 */
@Injectable()
export class FanOutHandler extends JobHandler<typeof fanOutJob> {
  readonly job = fanOutJob;

  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly jobs: JobQueue,
  ) {
    super();
  }

  async handle({ broadcastId }: z.output<typeof fanOutJob.schema>, { signal }: Pick<JobContext, 'signal'>) {
    let more = true;
    while (more) {
      signal.throwIfAborted();
      more = await this.unitOfWork.run((em) => this.addChunk(em, broadcastId));
    }
  }

  /** Returns true while there is more to do. The lock keeps a cancellation or a second run out of the chunk. */
  private async addChunk(em: EntityManager, broadcastId: string): Promise<boolean> {
    const broadcast = await em.findOne(Broadcast, { id: broadcastId }, { lockMode: LockMode.PESSIMISTIC_WRITE });
    if (broadcast?.status !== 'sending') return false;
    const { channels, startedAt, total } = broadcast;
    const recipients = await findRecipients(em, broadcast);
    const start = startedAt?.getTime() ?? Date.now();
    const deliveries = recipients
      .flatMap((user) => channels.filter((channel) => user[channel]).map((channel) => ({ userId: user.id, channel })))
      .map((delivery, index) => {
        const payload = { broadcastId, ...delivery };
        const runAt = new Date(start + ((total + index) * 1000) / deliveriesPerSecond);
        return { payload, key: deliveryKey(payload), runAt };
      });
    broadcast.total += await this.jobs.enqueueMany(em, deliverJob, deliveries);
    const last = recipients.length === chunkSize ? recipients.at(-1) : undefined;
    broadcast.fanOutCursor = last?.id ?? endOfUsers;
    finishWhenSettled(broadcast);
    return last !== undefined;
  }
}

/** The next accounts of the audience, and by which channels each can be reached. */
function findRecipients(em: EntityManager, { fanOutCursor, audienceLocale }: Broadcast): Promise<Recipient[]> {
  return sql<Recipient>(
    em,
    `select u.id, u.email is not null and u.email_verified_at is not null as email,
            exists (select from user_identities i where i.user_id = u.id and i.provider = 'telegram') as telegram
     from users u
     where u.id > ? and u.status = 'active' ${audienceLocale ? 'and u.locale = ?' : ''}
     order by u.id limit ${chunkSize}`,
    [fanOutCursor ?? beforeAllUsers, ...(audienceLocale ? [audienceLocale] : [])],
  );
}
