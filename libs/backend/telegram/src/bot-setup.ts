import { createHash } from 'node:crypto';
import { PeriodicTask, Redis } from '@app/core';
import { defaultLocale, locales } from '@app/i18n';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Bot, GrammyError } from 'grammy';
import { miniAppUrlOf, telegramConfig, type TelegramConfig, webhookOf, type WebhookTarget } from './config';
import { allowedUpdates, commands } from './handlers';
import { texts } from './texts';

const minute = 60_000;
const checkEveryMs = 10 * minute;
const retryMs = minute;
const lockMs = 5 * minute;
const rememberMs = 7 * 24 * 60 * minute;
const backlogLimit = 100;

/**
 * Tells Telegram about commands, the menu button and the webhook, in the background and one replica at a time. What
 * was sent is remembered, so a restart sends nothing. Later runs repair a webhook that somebody changed.
 */
@Injectable()
export class BotSetup extends PeriodicTask {
  readonly name = 'telegram-setup';
  everyMs = checkEveryMs;
  private readonly logger = new Logger(BotSetup.name);
  private readonly keyPrefix: string;

  constructor(
    @Inject(telegramConfig.token) private readonly config: TelegramConfig,
    private readonly bot: Bot,
    private readonly redis: Redis,
  ) {
    super();
    this.keyPrefix = `telegram:setup:${config.TELEGRAM_BOT_TOKEN.split(':')[0]}`;
  }

  protected async run(signal: AbortSignal): Promise<void> {
    this.everyMs = retryMs;
    try {
      const done = await this.redis.withLock(`${this.keyPrefix}:lock`, lockMs, async () => {
        await this.describe(signal);
        const webhook = webhookOf(this.config);
        if (webhook) await this.checkWebhook(webhook);
        return true;
      });
      if (done) this.everyMs = checkEveryMs;
    } catch (error) {
      const waitSeconds = error instanceof GrammyError ? (error.parameters.retry_after ?? 0) : 0;
      this.everyMs = Math.max(retryMs, waitSeconds * 1000);
      throw error;
    }
  }

  private async describe(signal: AbortSignal): Promise<void> {
    const { api } = this.bot;
    // The list without a language is for everybody whose language has none of its own.
    for (const locale of [undefined, ...locales]) {
      const t = texts[locale ?? defaultLocale];
      const list = commands.map((command) => ({ command, description: t(`commands.${command}`) }));
      signal.throwIfAborted();
      await this.once(`commands:${locale ?? 'default'}`, list, () =>
        api.setMyCommands(list, { scope: { type: 'all_private_chats' }, language_code: locale }),
      );
    }
    const url = miniAppUrlOf(this.config);
    if (!url) return;
    const button = { type: 'web_app' as const, text: texts[defaultLocale]('open_app'), web_app: { url } };
    await this.once('menu', button, () => api.setChatMenuButton({ menu_button: button }));
  }

  private async checkWebhook({ url, secret }: WebhookTarget): Promise<void> {
    const { api } = this.bot;
    const info = await api.getWebhookInfo();
    const intact = info.url === url && sameItems(info.allowed_updates ?? [], allowedUpdates);
    if (!intact) await this.redis.delete(`${this.keyPrefix}:webhook`);
    await this.once('webhook', { url, secret, allowedUpdates }, () =>
      api.setWebhook(url, { secret_token: secret, allowed_updates: allowedUpdates }),
    );
    const waiting = info.pending_update_count;
    // Telegram keeps the last error after it is over: only a fresh one with updates waiting means trouble.
    const failing = waiting > 0 && Date.now() - (info.last_error_date ?? 0) * 1000 < checkEveryMs;
    if (waiting >= backlogLimit || failing) {
      this.logger.warn('Telegram cannot deliver updates', { waiting, lastError: info.last_error_message });
    }
  }

  /** Sends `wanted` unless exactly this was sent before. */
  private async once(name: string, wanted: unknown, send: () => Promise<unknown>): Promise<void> {
    const key = `${this.keyPrefix}:${name}`;
    const hash = createHash('sha256').update(JSON.stringify(wanted)).digest('hex');
    if ((await this.redis.get(key)) === hash) return;
    await send();
    await this.redis.set(key, hash, rememberMs);
    this.logger.log(`Updated ${name}`);
  }
}

const sameItems = (left: readonly string[], right: readonly string[]) =>
  [...left].sort().join() === [...right].sort().join();
