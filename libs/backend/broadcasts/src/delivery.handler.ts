import { sql, UnitOfWork } from '@app/database';
import type { Locale } from '@app/i18n';
import { type JobContext, JobHandler, PermanentFailure } from '@app/jobs';
import { MessageDelivery } from '@app/notifications';
import { EntityManager, LockMode } from '@mikro-orm/postgresql';
import { Injectable, Logger } from '@nestjs/common';
import { Broadcast, finishWhenSettled } from './broadcast.entity';
import { deliverJob, type Delivery, deliveryKey } from './jobs';

const addressOf = {
  email: 'case when u.email_verified_at is not null then u.email end',
  telegram: `(select i.subject from user_identities i where i.user_id = u.id and i.provider = 'telegram')`,
};

/**
 * Sends one broadcast to one account by one channel. A worker that dies between the send and `settle` sends again;
 * the counters stay right in any case.
 */
@Injectable()
export class DeliveryHandler extends JobHandler<typeof deliverJob> {
  readonly job = deliverJob;
  private readonly logger = new Logger(DeliveryHandler.name);

  constructor(
    private readonly em: EntityManager,
    private readonly unitOfWork: UnitOfWork,
    private readonly messages: MessageDelivery,
  ) {
    super();
  }

  async handle(delivery: Delivery, { id, signal }: JobContext): Promise<void> {
    if (delivery.outcome === 'delivered') return;
    const broadcast = await this.em.findOne(Broadcast, { id: delivery.broadcastId });
    if (!broadcast || broadcast.status === 'canceled') return;
    try {
      await this.send(id, delivery, broadcast, signal);
    } catch (error) {
      if (!(error instanceof PermanentFailure)) throw error;
      // An account that cannot be reached is an expected result, not a dead job for an administrator to look at.
      this.logger.warn(`Broadcast ${broadcast.id} did not reach account ${delivery.userId}: ${error.message}`);
      return this.settle(delivery, 'failed');
    }
    await this.settle(delivery, 'delivered');
  }

  /** A worker may have died after the delivery was counted: then the job is dead, but the message arrived. */
  override async onDead(delivery: Delivery): Promise<void> {
    if (delivery.outcome !== 'delivered') await this.settle(delivery, 'failed');
  }

  private async send(id: string, { userId, channel }: Delivery, { title, body }: Broadcast, signal: AbortSignal) {
    const [user] = await sql<{ locale: Locale; address: string | null }>(
      this.em,
      `select u.locale, ${addressOf[channel]} as address from users u where u.id = ? and u.status = 'active'`,
      [userId],
    );
    if (!user?.address) throw new PermanentFailure('The account has no address any more');
    const { address, locale } = user;
    if (channel === 'telegram') return this.messages.telegram({ chatId: address, title, body, signal });
    await this.messages.email({ id, to: address, template: 'broadcast', data: { title, body }, locale });
  }

  /**
   * Counts the delivery once: the outcome in the job changes in the same transaction, and only from the value this
   * run has seen. A dead job that an administrator starts again moves from one counter to the other.
   */
  private async settle(delivery: Delivery, outcome: 'delivered' | 'failed'): Promise<void> {
    const { outcome: previous } = delivery;
    await this.unitOfWork.run(async (em) => {
      const [changed] = await sql(
        em,
        `update jobs set payload = payload || jsonb_build_object('outcome', ?::text)
         where name = ? and key = ? and finished_at is null and payload->>'outcome' is not distinct from ?::text
         returning id`,
        [outcome, deliverJob.name, deliveryKey(delivery), previous ?? null],
      );
      if (!changed) return;
      const id = delivery.broadcastId;
      const broadcast = await em.findOneOrFail(Broadcast, { id }, { lockMode: LockMode.PESSIMISTIC_WRITE });
      if (previous) broadcast[previous] -= 1;
      broadcast[outcome] += 1;
      finishWhenSettled(broadcast);
    });
  }
}
