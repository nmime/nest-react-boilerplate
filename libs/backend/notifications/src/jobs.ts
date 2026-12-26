import { emailSchema, localeSchema } from '@app/contracts';
import { defineJob } from '@app/jobs';
import { z } from 'zod';
import { type EmailTemplate, emailTemplates } from './templates';

/**
 * Only the name of the template and its data are stored; the text is made by the worker. The time limit covers the
 * connection, the greeting and a slow answer: a mail cannot be called back.
 */
export const sendEmailJob = defineJob({
  name: 'notifications.email',
  schema: z.object({
    /** Also the key of the job. */
    id: z.uuid(),
    to: emailSchema,
    template: z.enum(Object.keys(emailTemplates) as EmailTemplate[]),
    data: z.record(z.string(), z.unknown()),
    locale: localeSchema,
  }),
  timeoutMs: 60_000,
});
