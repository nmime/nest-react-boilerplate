import { Redis, unavailable } from '@app/core';
import { type BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { Bot, BotError, Context, GrammyError } from 'grammy';
import type { Update } from 'grammy/types';
import { grammySignal } from './bot';

const initTimeoutMs = 5000;
/** Until an update is handled its mark is short-lived, so an update of a process that died is taken again. */
const claimMs = 60_000;
/** Telegram keeps an undelivered update for a day. */
const rememberMs = 2 * 24 * 60 * 60 * 1000;

/** The one way into the bot for both transports. */
@Injectable()
export class UpdateProcessor implements BeforeApplicationShutdown {
  private readonly logger = new Logger(UpdateProcessor.name);
  /** The last update of every chat that has work in progress. */
  private readonly chats = new Map<number, Promise<void>>();

  constructor(
    private readonly redis: Redis,
    private readonly bot: Bot,
  ) {}

  /**
   * Handles an update once, after the earlier ones of its chat; other chats do not wait. Throws only when the update
   * was not taken, so Telegram has to send it again. An error in a handler is logged and ends there: the same update
   * would fail again and again.
   */
  async accept(update: Update): Promise<void> {
    if (!this.bot.isInited()) {
      await this.bot.init(grammySignal(AbortSignal.timeout(initTimeoutMs))).catch((error: unknown) => {
        throw unavailable('Telegram does not answer', error);
      });
    }
    const { botInfo, api } = this.bot;
    const mark = `telegram:update:${botInfo.id}:${update.update_id}`;
    if (!(await this.redis.setIfAbsent(mark, 'claimed', claimMs))) {
      if ((await this.redis.get(mark)) === 'handled') return;
      throw unavailable('The update is being handled');
    }

    const { chatId, from } = new Context(update, api, botInfo);
    const chat = chatId ?? from?.id ?? update.update_id;
    const turn = (this.chats.get(chat) ?? Promise.resolve()).then(() => this.handle(update, mark));
    this.chats.set(chat, turn);
    await turn;
    if (this.chats.get(chat) === turn) this.chats.delete(chat);
  }

  /** Handlers finish before the database and Redis close. */
  async beforeApplicationShutdown(): Promise<void> {
    await Promise.all(this.chats.values());
  }

  private async handle(update: Update, mark: string): Promise<void> {
    try {
      await this.bot.handleUpdate(update);
    } catch (error) {
      const cause = error instanceof BotError ? error.error : error;
      const kind = Object.keys(update).find((key) => key !== 'update_id');
      const level = isExpected(cause) ? 'debug' : 'error';
      this.logger[level]('Update failed', { updateId: update.update_id, kind }, cause);
    }
    await this.redis.set(mark, 'handled', rememberMs).catch((error: unknown) => {
      this.logger.warn('An update may be handled twice', { updateId: update.update_id }, error);
    });
  }
}

/** The person blocked the bot, or pressed a button while the bot was down. */
const isExpected = (error: unknown) =>
  error instanceof GrammyError && (error.error_code === 403 || error.description.includes('query is too old'));
