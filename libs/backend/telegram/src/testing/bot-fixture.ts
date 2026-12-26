import type { Redis } from '@app/core';
import type { Locale } from '@app/i18n';
import { Logger } from '@nestjs/common';
import type { Transformer } from 'grammy';
import type { Update, User } from 'grammy/types';
import { createBot } from '../bot';
import type { BotAccounts } from '../bot-accounts';
import { telegramConfig } from '../config';
import { UpdateProcessor } from '../update-processor';

// The failures below are on purpose.
Logger.overrideLogger(false);

export const person: User = { id: 7, is_bot: false, first_name: 'Ann', language_code: 'en-GB' };
export const webhookSecret = 's'.repeat(40);

export const testConfig = (env: NodeJS.ProcessEnv = {}) =>
  telegramConfig.load({ TELEGRAM_BOT_TOKEN: '42:test', PUBLIC_URL: 'https://app.example.com', ...env });

/** Keeps values without expiry; `failing` makes it unavailable. */
function fakeRedis() {
  const values = new Map<string, string>();
  const counts = new Map<string, number>();
  const redis = { values, failing: false };
  const answer = async <T>(work: () => T): Promise<T> => {
    if (redis.failing) throw new Error('Redis is away');
    return work();
  };
  const setIfAbsent = (key: string, value: string) => answer(() => !values.has(key) && Boolean(values.set(key, value)));
  const methods = {
    setIfAbsent,
    get: (key: string) => answer(() => values.get(key) ?? null),
    set: (key: string, value: string) => answer(() => void values.set(key, value)),
    delete: (key: string) => answer(() => void values.delete(key)),
    incrementWithWindow: (key: string, windowMs: number) =>
      answer(() => {
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return { count, resetMs: windowMs };
      }),
    async withLock<T>(key: string, _ttlMs: number, work: () => Promise<T>) {
      if (!(await setIfAbsent(key, 'owner'))) return undefined;
      return work().finally(() => values.delete(key));
    },
  };
  return { ...methods, state: redis, asRedis: methods as unknown as Redis };
}

type Refusal = { error_code: number; description: string; parameters?: { retry_after?: number } };
interface Call {
  method: string;
  payload: Record<string, unknown>;
}

/** Stands in for the Telegram servers: records calls, refuses what `refuse` names, and a second callback answer. */
export function fakeTelegram() {
  const calls: Call[] = [];
  const results: Record<string, unknown> = {
    getMe: { id: 42, is_bot: true, first_name: 'Bot', username: 'test_bot' },
    getWebhookInfo: { url: '', pending_update_count: 0 },
  };
  const refuse: Record<string, Refusal> = {};
  const answered = new Set<unknown>();
  const reply = (method: string, payload: Record<string, unknown>) => {
    calls.push({ method, payload });
    if (method === 'answerCallbackQuery') {
      if (answered.has(payload['callback_query_id'])) throw new Error('Callback was answered twice');
      answered.add(payload['callback_query_id']);
    }
    const refusal = refuse[method];
    return refusal ? { ok: false, ...refusal } : { ok: true, result: results[method] ?? true };
  };
  const transport = (async (_previous, method, payload) => reply(method, { ...payload })) as Transformer;
  const callsOf = (...methods: string[]) =>
    calls.filter(({ method }) => methods.includes(method)).map(({ payload }) => payload);
  return { calls, results, refuse, transport, callsOf };
}

/** Accounts by Telegram id. */
function fakeAccounts(known: Record<number, Locale> = {}) {
  const accounts: Pick<BotAccounts, 'localeOf' | 'setLocale' | 'preview' | 'link'> = {
    localeOf: async (id) => known[id] ?? null,
    async setLocale(id, locale) {
      if (!known[id]) return false;
      known[id] = locale;
      return true;
    },
    preview: async () => ({ displayName: 'Ann B.', email: 'a***@example.com' }),
    link: async () => undefined,
  };
  return accounts;
}

/** The real bot and update processor on fakes. */
export function createBotFixture({ known, env }: { known?: Record<number, Locale>; env?: NodeJS.ProcessEnv } = {}) {
  const redis = fakeRedis();
  const telegram = fakeTelegram();
  const accounts = fakeAccounts(known);
  const config = testConfig(env);
  const bot = createBot(config, accounts as BotAccounts, redis.asRedis);
  bot.api.config.use(telegram.transport);
  const processor = new UpdateProcessor(redis.asRedis, bot as never);
  return { ...fakeUpdates(), accounts, bot, config, processor, redis, telegram };
}

/** Updates with rising ids, as Telegram sends them. */
export function fakeUpdates() {
  let updateId = 100;
  const message = (text: string, { from = person, type = 'private' } = {}): Update => ({
    update_id: (updateId += 1),
    message: {
      message_id: updateId,
      date: 0,
      from,
      chat: { id: from.id, type, first_name: from.first_name } as never,
      text,
      entities: text.startsWith('/')
        ? [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]?.length ?? 0 }]
        : undefined,
    },
  });
  const press = (data: string): Update => {
    const shown = message('menu').message;
    if (!shown) throw new Error('No message');
    updateId += 1;
    return {
      update_id: updateId,
      callback_query: { id: `press-${updateId}`, chat_instance: '1', from: person, data, message: shown },
    };
  };
  return { message, press };
}
