import { sql } from '@app/database';
import { JobHandler } from '@app/jobs';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { sendEmailJob } from './jobs';
import { MessageDelivery } from './message-delivery';

type EmailPayload = z.output<typeof sendEmailJob.schema>;

/** A worker that dies between the send and the acknowledgement sends again, with the same Message-ID. */
@Injectable()
export class SendEmailHandler extends JobHandler<typeof sendEmailJob> {
  readonly job = sendEmailJob;

  constructor(
    private readonly delivery: MessageDelivery,
    private readonly em: EntityManager,
  ) {
    super();
  }

  async handle(payload: EmailPayload): Promise<void> {
    await this.delivery.email(payload);
    await this.eraseLink(payload);
  }

  override onDead(payload: EmailPayload): Promise<void> {
    return this.eraseLink(payload);
  }

  /**
   * Links may be one-time secrets and finished jobs are kept, so the link goes as soon as nobody will send it. A dead
   * job without its link cannot be retried: the person has to ask for a new e-mail.
   */
  private async eraseLink({ id }: EmailPayload): Promise<void> {
    await sql(
      this.em,
      `update jobs set payload = payload #- '{data,url}' where name = ? and key = ? and finished_at is null`,
      [sendEmailJob.name, id],
    );
  }
}
