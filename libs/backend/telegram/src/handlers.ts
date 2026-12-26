import { productName } from '@app/contracts';
import { AppError } from '@app/core';
import { isLocale, type Locale, localeNames, locales, type Translator } from '@app/i18n';
import { Composer, type Context, InlineKeyboard, type MiddlewareFn } from 'grammy';
import type { BotAccounts } from './bot-accounts';
import { render } from './render';
import { type TextKey, texts } from './texts';

export type BotContext = Context & { t: Translator<TextKey> };

interface HandlerOptions {
  accounts: BotAccounts;
  miniAppUrl?: string;
}

/** Drives the handlers below, the command menu in Telegram and the text of /help. */
export const commands = ['start', 'help', 'language'] as const;

/**
 * One entry per kind of update the bot handles. Telegram is asked for exactly these kinds, so a new kind of update
 * needs nothing but a new entry.
 */
const handlers = { message: messageHandler, callback_query: buttonHandler };
type HandledUpdate = keyof typeof handlers;
export const allowedUpdates: readonly HandledUpdate[] = Object.keys(handlers) as HandledUpdate[];

export function installHandlers(bot: Composer<BotContext>, options: HandlerOptions): void {
  for (const kind of allowedUpdates) bot.on(kind, handlers[kind](options));
}

function messageHandler({ accounts, miniAppUrl }: HandlerOptions): MiddlewareFn<BotContext> {
  const run: Record<(typeof commands)[number], (ctx: BotContext & { match: string }) => Promise<void>> = {
    async start(ctx) {
      const linkToken = /^link_(.+)$/.exec(ctx.match)?.[1];
      if (linkToken) await askToLink(ctx, linkToken);
      else await render(ctx, ctx.t('start', { product: productName }), appButton(ctx, miniAppUrl));
    },
    async help(ctx) {
      const list = commands.map((command) => `/${command} - ${ctx.t(`commands.${command}`)}`).join('\n');
      const text = [ctx.t('help', { product: productName }), list, ctx.t('help.link')].join('\n\n');
      await render(ctx, text, appButton(ctx, miniAppUrl));
    },
    async language(ctx) {
      const linked = ctx.from && (await accounts.localeOf(ctx.from.id));
      if (linked) await render(ctx, ctx.t('language.choose'), languageKeyboard(linked));
      else await render(ctx, ctx.t('language.no_account'), appButton(ctx, miniAppUrl));
    },
  };

  /** Anybody can send a link of their own account, so nothing is connected before the person has seen which one. */
  async function askToLink(ctx: BotContext, linkToken: string): Promise<void> {
    const account = await accounts.preview(linkToken).catch(refusalOf);
    if (typeof account === 'string') return render(ctx, ctx.t(account), appButton(ctx, miniAppUrl));
    const { displayName, email } = account;
    const named = email ? `${displayName}\n${email}` : displayName;
    const text = [ctx.t('link.ask', { product: productName }), named, ctx.t('link.warning')].join('\n\n');
    // Telegram allows 64 bytes of data; a token has 43.
    const keyboard = new InlineKeyboard()
      .text(ctx.t('link.confirm'), `link:${linkToken}`)
      .text(ctx.t('link.cancel'), 'link-cancel');
    await render(ctx, text, keyboard);
  }

  const composer = new Composer<BotContext>();
  for (const command of commands) composer.command(command, run[command]);
  // Not every message: Telegram also reports pinned messages and the like as one.
  composer.on(['message:text', 'message:file'], (ctx) => render(ctx, ctx.t('unknown_message')));
  return composer.middleware();
}

function buttonHandler({ accounts, miniAppUrl }: HandlerOptions): MiddlewareFn<BotContext> {
  /** Does what the button says and returns a short notice for the person. The data may be old or made up. */
  async function press(ctx: BotContext): Promise<string | undefined> {
    const [action, value] = ctx.callbackQuery?.data?.split(':') ?? [];
    if (action === 'language' && isLocale(value) && ctx.from) {
      if (!(await accounts.setLocale(ctx.from.id, value))) return ctx.t('language.no_account');
      ctx.t = texts[value];
      await render(ctx, ctx.t('language.changed'), languageKeyboard(value));
      return undefined;
    }
    if (action === 'link' && value && ctx.from) {
      await link(ctx, value, ctx.from);
      return undefined;
    }
    if (action === 'link-cancel') {
      await render(ctx, ctx.t('link.canceled'));
      return undefined;
    }
    return ctx.t('menu_outdated');
  }

  async function link(ctx: BotContext, linkToken: string, from: NonNullable<Context['from']>): Promise<void> {
    const refusal = await accounts.link(linkToken, from).catch(refusalOf);
    if (refusal) return render(ctx, ctx.t(refusal));
    // The account may prefer another language than Telegram does.
    ctx.t = texts[(await accounts.localeOf(from.id)) ?? ctx.t.locale];
    await render(ctx, ctx.t('link.done'), appButton(ctx, miniAppUrl));
  }

  // Telegram shows a spinner until the press is answered, and accepts one answer: here, and nowhere else.
  return async (ctx) => {
    let notice: string | undefined;
    try {
      notice = await press(ctx);
    } catch (error) {
      await ctx.answerCallbackQuery(ctx.t('failed')).catch(() => undefined);
      throw error;
    }
    await ctx.answerCallbackQuery(notice);
  };
}

/** The text that explains why a link does not work; any other error goes on. */
function refusalOf(error: unknown): TextKey {
  if (error instanceof AppError && error.code === 'token_invalid') return 'link.invalid';
  if (error instanceof AppError && error.code === 'identity_in_use') return 'link.taken';
  throw error;
}

const appButton = ({ t }: BotContext, miniAppUrl: string | undefined) =>
  miniAppUrl ? new InlineKeyboard().webApp(t('open_app'), miniAppUrl) : undefined;

function languageKeyboard(current: Locale): InlineKeyboard {
  return InlineKeyboard.from(
    locales.map((locale) => [
      InlineKeyboard.text(`${locale === current ? '✓ ' : ''}${localeNames[locale]}`, `language:${locale}`),
    ]),
  );
}
