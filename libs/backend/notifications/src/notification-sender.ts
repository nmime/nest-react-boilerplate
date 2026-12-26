import { newId } from '@app/database';
import type { Locale } from '@app/i18n';
import { JobQueue } from '@app/jobs';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { sendEmailJob } from './jobs';
import { type EmailTemplate, type EmailTemplates, emailTemplates } from './templates';

/**
 * Leaves e-mails for the worker, in the caller's transaction: nothing is sent when it rolls back. Throws when the
 * data does not fit the template.
 */
@Injectable()
export class NotificationSender {
  constructor(private readonly jobs: JobQueue) {}

  async email<Template extends EmailTemplate>(
    em: EntityManager,
    to: string,
    template: Template,
    data: EmailTemplates[Template],
    locale: Locale,
  ): Promise<void> {
    const id = newId();
    const payload = { id, to, template, data: emailTemplates[template].parse(data), locale };
    await this.jobs.enqueue(em, sendEmailJob, payload, { key: id });
  }
}
