import { ConfigError, type ConfigOf, defineConfig, flag } from '@app/core';
import { z } from 'zod';

export const telegramConfig = defineConfig('telegram bot', ({ hardened }) => ({
  TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[\w-]+$/, 'must look like 123456:letters-and-digits'),
  TELEGRAM_WEBHOOK_URL: z.url({ protocol: /^https$/, error: 'must be an https:// URL' }).optional(),
  TELEGRAM_WEBHOOK_SECRET: z
    .string()
    .regex(/^[\w-]{32,256}$/, 'must have 32 to 256 letters, digits, "_" or "-"')
    .optional(),
  /** Polling works for one process only, so a hardened environment has to ask for it. */
  TELEGRAM_ALLOW_POLLING: flag().default(!hardened),
  PUBLIC_URL: hardened ? z.url({ protocol: /^https$/ }) : z.url().default('http://localhost:5173'),
}));
export type TelegramConfig = ConfigOf<typeof telegramConfig>;

export interface WebhookTarget {
  url: string;
  path: string;
  secret: string;
}

/** Where Telegram sends updates, or null when the bot polls for them. */
export function webhookOf(config: TelegramConfig): WebhookTarget | null {
  const { TELEGRAM_WEBHOOK_URL: url, TELEGRAM_WEBHOOK_SECRET: secret } = config;
  if (url && secret) return { url, path: new URL(url).pathname, secret };
  if (url) throw new ConfigError('TELEGRAM_WEBHOOK_SECRET: is required with TELEGRAM_WEBHOOK_URL');
  if (config.TELEGRAM_ALLOW_POLLING) return null;
  throw new ConfigError('Set TELEGRAM_WEBHOOK_URL, or TELEGRAM_ALLOW_POLLING=true to run a single polling process');
}

/** Telegram opens Mini Apps over https only; without it the bot has no app button. */
export const miniAppUrlOf = ({ PUBLIC_URL }: TelegramConfig) =>
  PUBLIC_URL.startsWith('https://') ? PUBLIC_URL : undefined;
