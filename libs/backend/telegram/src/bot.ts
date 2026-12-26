import type { Redis } from '@app/core';
import { matchLocale } from '@app/i18n';
import { Logger } from '@nestjs/common';
import { Bot, GrammyError, HttpError, type MiddlewareFn } from 'grammy';
import type { BotAccounts } from './bot-accounts';
import { miniAppUrlOf, type TelegramConfig } from './config';
import { type BotContext, installHandlers } from './handlers';
import { texts } from './texts';

export type TelegramBot = Bot<BotContext>;

/** How long Telegram may hold a poll open; every other call answers at once. */
export const pollSeconds = 20;
const requestTimeoutSeconds = pollSeconds + 5;
const flood = { limit: 20, windowMs: 10_000 };

/** grammY types its signals after an old polyfill; at run time it takes the native ones. */
export const grammySignal = (signal: AbortSignal) => signal as unknown as Parameters<Bot['init']>[0];

/** Builds the bot without contacting Telegram. */
export function createBot(config: TelegramConfig, accounts: BotAccounts, redis: Redis): TelegramBot {
  const bot = new Bot<BotContext>(config.TELEGRAM_BOT_TOKEN, { client: { timeoutSeconds: requestTimeoutSeconds } });
  bot.use((ctx, next) => {
    // App buttons work in private chats only, and in a group every answer would disturb the others.
    if (ctx.message && ctx.message.chat.type !== 'private') return;
    ctx.t = texts[matchLocale(ctx.from?.language_code)];
    return next();
  });
  bot.use(floodControl(redis), accountLocale(accounts), apology);
  installHandlers(bot, { accounts, miniAppUrl: miniAppUrlOf(config) });
  return bot;
}

/** Beyond the limit a chat gets one warning per window, so a flood is never answered with a flood. */
function floodControl(redis: Redis): MiddlewareFn<BotContext> {
  return async (ctx, next) => {
    const window = redis.incrementWithWindow(`telegram:flood:${ctx.from?.id}`, flood.windowMs);
    // Without Redis everybody passes.
    const count = await window.then(
      (result) => result.count,
      () => 0,
    );
    if (count <= flood.limit) return next();
    if (ctx.callbackQuery) await ctx.answerCallbackQuery(ctx.t('slow_down'));
    else if (count === flood.limit + 1) await ctx.reply(ctx.t('slow_down'));
  };
}

/** The language of the account wins over the language of Telegram. */
function accountLocale(accounts: BotAccounts): MiddlewareFn<BotContext> {
  const logger = new Logger('TelegramBot');
  return async (ctx, next) => {
    const locale = await accounts.localeOf(ctx.from?.id ?? 0).catch((error: unknown) => {
      logger.warn('The language of the account is unknown', error);
      return null;
    });
    if (locale) ctx.t = texts[locale];
    await next();
  };
}

/** A failed command gets an answer too, unless Telegram itself is what failed. */
const apology: MiddlewareFn<BotContext> = async (ctx, next) => {
  try {
    await next();
  } catch (error) {
    const telegramFailed = error instanceof GrammyError || error instanceof HttpError;
    if (ctx.message && !telegramFailed) await ctx.reply(ctx.t('failed')).catch(() => undefined);
    throw error;
  }
};
