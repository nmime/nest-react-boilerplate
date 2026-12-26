import { productName } from '@app/contracts';
import { type ConfigOf, defineConfig } from '@app/core';
import { z } from 'zod';

/** Read by the worker only: everybody else just leaves jobs. */
export const notificationsConfig = defineConfig('notifications', ({ hardened }) => {
  const url = z.url({ protocol: /^smtps?$/, error: 'must be a smtp:// or smtps:// URL' });
  const from = z.string().regex(/^[^\r\n]*\S@\S+$/, 'must contain an e-mail address');
  return {
    /** Options go into the query: `smtp://user:password@host:587?requireTLS=true`. */
    SMTP_URL: hardened ? url : url.default('smtp://localhost:51025'),
    MAIL_FROM: hardened ? from : from.default(`${productName} <no-reply@example.com>`),
    /** Without it Telegram messages fail for good. */
    TELEGRAM_BOT_TOKEN: z
      .string()
      .regex(/^\d+:[\w-]+$/, 'must be a bot token')
      .optional(),
  };
});
export type NotificationsConfig = ConfigOf<typeof notificationsConfig>;
