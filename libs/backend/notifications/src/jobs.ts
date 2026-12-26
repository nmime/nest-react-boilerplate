import { emailSchema, localeSchema } from '@app/contracts';
import { defineJob } from '@app/jobs';
import { z } from 'zod';
import { emailTemplates, telegramTemplates } from './templates';

/** Only names and data are stored; the text is made by the worker. */
const message = z.object({
  /** Also the key of the job. */
  id: z.uuid(),
  data: z.record(z.string(), z.unknown()),
  locale: localeSchema,
});

/** The time limit covers the connection, the greeting and a slow answer: a mail cannot be called back. */
export const sendEmailJob = defineJob({
  name: 'notifications.email',
  schema: message.extend({ to: emailSchema, template: z.enum(keysOf(emailTemplates)) }),
  timeoutMs: 60_000,
});

export const sendTelegramJob = defineJob({
  name: 'notifications.telegram',
  schema: message.extend({ chatId: z.string(), template: z.enum(keysOf(telegramTemplates)) }),
});

function keysOf<Key extends string>(record: Record<Key, unknown>): Key[] {
  return Object.keys(record) as Key[];
}
