import { fetchJson, notFound, Redis, unauthorized, unavailable } from '@app/core';
import { UnitOfWork } from '@app/database';
import { type Locale, matchLocale } from '@app/i18n';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { parse, validate } from '@tma.js/init-data-node';
import { z } from 'zod';
import { telegramAuthConfig, type TelegramAuthConfig } from './config';
import { User, UserIdentity } from './entities';
import { type ExternalAccount, IdentitiesService } from './identities.service';
import { OneTimeTokens } from './one-time-tokens';
import type { Client, SignedIn } from './sessions.service';

const initDataSeconds = 300;
const botAnswer = z.object({ result: z.object({ username: z.string() }) });

/** The fields of a Bot API `User` that matter here; the Mini App sends the same object. */
export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

const toExternal = ({ id, first_name, last_name, username, language_code }: TelegramUser): ExternalAccount => ({
  provider: 'telegram',
  subject: String(id),
  emailVerified: false,
  profile: { name: [first_name, last_name].filter(Boolean).join(' '), username },
  locale: matchLocale(language_code),
});

/** Asks Telegram for the bot's name once. Failures are forgotten after a while and never stop the process. */
@Injectable()
export class TelegramBotName {
  private readonly logger = new Logger(TelegramBotName.name);
  private name: string | null = null;
  private loading?: Promise<void>;
  private retryAt = 0;

  constructor(@Inject(telegramAuthConfig.token) private readonly config: TelegramAuthConfig) {}

  /** Null while Telegram is off or does not answer. */
  async get(): Promise<string | null> {
    const token = this.config.TELEGRAM_BOT_TOKEN;
    if (token && this.name === null && Date.now() >= this.retryAt) await (this.loading ??= this.load(token));
    return this.name;
  }

  private async load(token: string): Promise<void> {
    try {
      const url = `https://api.telegram.org/bot${token}/getMe`;
      this.name = (await fetchJson(url, { schema: botAnswer, timeoutMs: 3000 })).result.username;
    } catch (error) {
      this.retryAt = Date.now() + 30_000;
      this.logger.warn('The name of the Telegram bot is unknown', error);
    } finally {
      this.loading = undefined;
    }
  }
}

/** Sign-in with the launch data that Telegram signs for the Mini App. */
@Injectable()
export class TelegramMiniApp {
  constructor(
    @Inject(telegramAuthConfig.token) private readonly config: TelegramAuthConfig,
    private readonly redis: Redis,
    private readonly identities: IdentitiesService,
  ) {}

  async signIn(initData: string, client: Client): Promise<SignedIn> {
    const token = this.config.TELEGRAM_BOT_TOKEN;
    if (!token) throw notFound();
    const { user, hash } = readInitData(initData, token);
    const mark = `telegram-init-data:${hash}`;
    // Unlike a throttle this must not pass without Redis: the same data would work again.
    if (!(await this.redis.setIfAbsent(mark, '1', initDataSeconds * 1000))) {
      throw unauthorized(undefined, 'sign_in_failed');
    }
    try {
      return await this.identities.signIn(toExternal(user), client);
    } catch (error) {
      // Nobody was signed in, so the launch may try again.
      await this.redis.delete(mark).catch(() => undefined);
      throw error;
    }
  }
}

/** The signature covers every other field, so the hash identifies one launch. */
export function readInitData(initData: string, token: string): { user: TelegramUser; hash: string } {
  try {
    validate(initData, token, { expiresIn: initDataSeconds });
    const { user, hash } = parse(initData);
    if (user && !user.is_bot) return { user, hash: hash.toLowerCase() };
  } catch {
    // Bad signature, too old or not init data at all: refused below without telling which.
  }
  throw unauthorized(undefined, 'sign_in_failed');
}

/** `a***@example.com`: enough for the owner to recognise it. */
export const maskEmail = (email: string) => email.replace(/^(.)[^@]*/, '$1***');

/** Connects accounts to Telegram through the bot. */
@Injectable()
export class TelegramAccounts {
  constructor(
    private readonly tokens: OneTimeTokens,
    private readonly identities: IdentitiesService,
    private readonly unitOfWork: UnitOfWork,
    private readonly bot: TelegramBotName,
    @Inject(telegramAuthConfig.token) private readonly config: TelegramAuthConfig,
  ) {}

  /** The link opens the bot, which receives `/start link_<token>`, shows `preview` and calls `link`. */
  async createLink(userId: string): Promise<{ url: string; expiresAt: Date }> {
    if (!this.config.TELEGRAM_BOT_TOKEN) throw notFound();
    const name = await this.bot.get();
    if (!name) throw unavailable();
    const { token, expiresAt } = await this.unitOfWork.run((em) => this.tokens.issue(em, userId, 'link-telegram'));
    return { url: `https://t.me/${name}?start=link_${token}`, expiresAt };
  }

  /**
   * Which account the link connects. The bot must ask before `link`: the link may come from somebody who wants the
   * Telegram account of the person in an account of their own. Throws `token_invalid`; the token stays usable.
   */
  async preview(em: EntityManager, linkToken: string): Promise<{ displayName: string; email: string | null }> {
    const { displayName, email } = await this.tokens.ownerOf(em, 'link-telegram', linkToken);
    // In one line, so that a name cannot pretend to be more than a name.
    return { displayName: displayName.replace(/\s+/g, ' '), email: email ? maskEmail(email) : null };
  }

  /**
   * Call it in a transaction. Throws `token_invalid`, or `identity_in_use` when this Telegram account already
   * belongs to another account or the account has another Telegram; a rollback then keeps the token usable.
   */
  async link(
    em: EntityManager,
    { linkToken, telegramUser }: { linkToken: string; telegramUser: TelegramUser },
  ): Promise<{ userId: string; displayName: string; locale: Locale }> {
    const { id: userId } = await this.tokens.consume(em, 'link-telegram', linkToken);
    const { displayName, locale } = await this.identities.connect(em, userId, toExternal(telegramUser));
    return { userId, displayName, locale };
  }

  /** The account of a Telegram user, if there is one. */
  async find(em: EntityManager, telegramId: number): Promise<User | null> {
    const identity = await em.findOne(UserIdentity, { provider: 'telegram', subject: String(telegramId) });
    return identity && em.findOne(User, { id: identity.userId, status: 'active' });
  }
}
