import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BotSetup } from './bot-setup';
import { createBotFixture, webhookSecret } from './testing/bot-fixture';

const url = 'https://app.example.com/telegram/webhook';
const minute = 60_000;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function createSetup(env: NodeJS.ProcessEnv = { TELEGRAM_WEBHOOK_URL: url, TELEGRAM_WEBHOOK_SECRET: webhookSecret }) {
  const fixture = createBotFixture({ env });
  const start = async (config = fixture.config) => {
    const setup = new BotSetup(config, fixture.bot as never, fixture.redis.asRedis);
    setup.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    return setup;
  };
  const registered = { url, pending_update_count: 0, allowed_updates: ['callback_query', 'message'] };
  const writes = () => fixture.telegram.calls.map(({ method }) => method).filter((method) => method.startsWith('set'));
  return { ...fixture, start, registered, writes };
}

it('describes the bot once, and again only what changed', async () => {
  const { start, telegram, registered, writes, config } = createSetup();
  await (await start()).beforeApplicationShutdown();
  expect(telegram.callsOf('setMyCommands').map((call) => call['language_code'])).toEqual([undefined, 'en', 'ru']);
  expect(telegram.callsOf('setChatMenuButton')).toHaveLength(1);
  expect(telegram.callsOf('setWebhook')).toEqual([
    { url, secret_token: webhookSecret, allowed_updates: ['message', 'callback_query'] },
  ]);

  telegram.results['getWebhookInfo'] = registered;
  telegram.calls.length = 0;
  await (await start()).beforeApplicationShutdown();
  expect(writes()).toEqual([]);

  await (await start({ ...config, TELEGRAM_WEBHOOK_SECRET: 'n'.repeat(40) })).beforeApplicationShutdown();
  expect(writes()).toEqual(['setWebhook']);
});

it('waits as long as Telegram asks and goes on where it stopped', async () => {
  const { start, telegram, writes } = createSetup();
  telegram.refuse['setChatMenuButton'] = {
    error_code: 429,
    description: 'Too Many Requests',
    parameters: { retry_after: 180 },
  };
  const setup = await start();
  delete telegram.refuse['setChatMenuButton'];
  telegram.calls.length = 0;
  await vi.advanceTimersByTimeAsync(179_000);
  expect(telegram.calls).toEqual([]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(writes()).toEqual(['setChatMenuButton', 'setWebhook']);
  await setup.beforeApplicationShutdown();
});

it('leaves the work to the replica that holds the lock', async () => {
  const { start, telegram, redis } = createSetup();
  redis.state.values.set('telegram:setup:42:lock', 'other');
  const setup = await start();
  expect(telegram.calls).toEqual([]);
  redis.state.values.clear();
  await vi.advanceTimersByTimeAsync(minute);
  expect(telegram.callsOf('setWebhook')).toHaveLength(1);
  await setup.beforeApplicationShutdown();
});

it('repairs a changed webhook and reports updates that wait', async () => {
  const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
  const { start, telegram, registered } = createSetup();
  const setup = await start();
  telegram.results['getWebhookInfo'] = { ...registered, last_error_date: 1, last_error_message: 'old' };
  await vi.advanceTimersByTimeAsync(10 * minute);
  expect(telegram.callsOf('setWebhook')).toHaveLength(1);
  expect(warn).not.toHaveBeenCalled();

  telegram.results['getWebhookInfo'] = {
    ...registered,
    url: 'https://other.example.com',
    pending_update_count: 3,
    last_error_date: Date.now() / 1000 + 9 * 60,
    last_error_message: 'Bad gateway',
  };
  await vi.advanceTimersByTimeAsync(10 * minute);
  expect(telegram.callsOf('setWebhook')).toHaveLength(2);
  expect(warn).toHaveBeenCalledWith(expect.any(String), { waiting: 3, lastError: 'Bad gateway' });
  await setup.beforeApplicationShutdown();
});

it('never touches the webhook while polling', async () => {
  const { start, telegram } = createSetup({});
  await (await start()).beforeApplicationShutdown();
  expect(telegram.callsOf('getWebhookInfo', 'setWebhook')).toEqual([]);
});
