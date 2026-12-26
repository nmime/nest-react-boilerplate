import type { Update } from 'grammy/types';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Polling } from './polling';
import { createBotFixture, webhookSecret } from './testing/bot-fixture';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Answers polls from `batches`, then holds them open until the signal aborts, as Telegram does. */
function startPolling(batches: Update[][], env?: NodeJS.ProcessEnv) {
  const fixture = createBotFixture({ env });
  fixture.bot.api.config.use(async (previous, method, payload, signal) => {
    const answer = await previous(method, payload, signal);
    if (method !== 'getUpdates' || !answer.ok) return answer;
    const batch = batches.shift();
    if (batch) return { ok: true, result: batch as never };
    return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));
  });
  const polling = new Polling(fixture.config, fixture.bot as never, fixture.processor);
  return { ...fixture, polling };
}

it('removes the webhook, handles batches and confirms them with the next poll', async () => {
  const batch: Update[] = [];
  const { polling, message, telegram } = startPolling([batch]);
  const update = message('/start');
  batch.push(update);
  polling.onApplicationBootstrap();
  await vi.advanceTimersByTimeAsync(0);
  expect(telegram.calls[0]?.method).toBe('deleteWebhook');
  expect(telegram.callsOf('getUpdates')).toEqual([
    expect.objectContaining({ allowed_updates: ['message', 'callback_query'] }),
    expect.objectContaining({ offset: update.update_id + 1 }),
  ]);
  expect(telegram.callsOf('sendMessage')).toHaveLength(1);
  await polling.beforeApplicationShutdown();
});

it('goes on after an error and does not confirm what was not taken', async () => {
  const batch: Update[] = [];
  const { polling, message, telegram, redis } = startPolling([batch, batch]);
  batch.push(message('/start'));
  redis.state.failing = true;
  polling.onApplicationBootstrap();
  await vi.advanceTimersByTimeAsync(0);
  expect(telegram.callsOf('sendMessage')).toHaveLength(0);

  redis.state.failing = false;
  await vi.advanceTimersByTimeAsync(5000);
  expect(telegram.callsOf('getUpdates')[1]?.['offset']).toBeUndefined();
  expect(telegram.callsOf('sendMessage')).toHaveLength(1);
  await polling.beforeApplicationShutdown();
});

it('stays off when a webhook is configured', async () => {
  const { polling, telegram } = startPolling([], {
    TELEGRAM_WEBHOOK_URL: 'https://app.example.com/telegram/webhook',
    TELEGRAM_WEBHOOK_SECRET: webhookSecret,
  });
  polling.onApplicationBootstrap();
  await vi.advanceTimersByTimeAsync(0);
  expect(telegram.calls).toEqual([]);
});
