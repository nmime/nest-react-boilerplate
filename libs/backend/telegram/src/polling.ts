import { PeriodicTask } from '@app/core';
import { Inject, Injectable } from '@nestjs/common';
import { Bot } from 'grammy';
import { grammySignal, pollSeconds } from './bot';
import { telegramConfig, type TelegramConfig, webhookOf } from './config';
import { allowedUpdates } from './handlers';
import { UpdateProcessor } from './update-processor';

/** Asks for updates when no webhook is configured. One run lasts until shutdown or an error, then starts again. */
@Injectable()
export class Polling extends PeriodicTask {
  readonly name = 'telegram-polling';
  readonly everyMs = 5000;
  private offset?: number;

  constructor(
    @Inject(telegramConfig.token) private readonly config: TelegramConfig,
    private readonly bot: Bot,
    private readonly updates: UpdateProcessor,
  ) {
    super();
  }

  override onApplicationBootstrap(): void {
    if (!webhookOf(this.config)) super.onApplicationBootstrap();
  }

  protected async run(signal: AbortSignal): Promise<void> {
    const aborting = grammySignal(signal);
    // Telegram refuses to be polled while it has a webhook.
    await this.bot.api.deleteWebhook({}, aborting);
    while (!signal.aborted) {
      const batch = await this.bot.api.getUpdates(
        { offset: this.offset, timeout: pollSeconds, allowed_updates: allowedUpdates },
        aborting,
      );
      // An update that was not taken stops here, before the offset confirms the batch.
      await Promise.all(batch.map((update) => this.updates.accept(update)));
      const last = batch.at(-1);
      if (last) this.offset = last.update_id + 1;
    }
  }
}
