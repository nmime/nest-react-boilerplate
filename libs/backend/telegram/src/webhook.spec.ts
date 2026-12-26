import { Redis } from '@app/core';
import { createTestApp } from '@app/core/testing';
import { Bot } from 'grammy';
import { expect, it, onTestFinished } from 'vitest';
import { telegramConfig, webhookOf } from './config';
import { createBotFixture, testConfig, webhookSecret } from './testing/bot-fixture';
import { UpdateProcessor } from './update-processor';
import { Webhook } from './webhook';

const env = {
  TELEGRAM_WEBHOOK_URL: 'https://app.example.com/telegram/webhook',
  TELEGRAM_WEBHOOK_SECRET: webhookSecret,
};

async function startWebhook() {
  const fixture = createBotFixture({ env });
  const app = await createTestApp(
    {
      providers: [
        { provide: telegramConfig.token, useValue: fixture.config },
        { provide: Redis, useValue: fixture.redis.asRedis },
        { provide: Bot, useValue: fixture.bot },
        UpdateProcessor,
        Webhook,
      ],
    },
    { rateLimit: { burst: 1, perSecond: 0.001 } },
  );
  onTestFinished(() => app.close());
  const post = async (payload: unknown, secret: string | undefined = webhookSecret) => {
    const response = await app.inject({
      method: 'POST',
      url: '/telegram/webhook',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
      payload: JSON.stringify(payload),
    });
    return response.statusCode;
  };
  return { ...fixture, post };
}

it('serves the path of the configured URL without a rate limit', async () => {
  const { post, message, telegram } = await startWebhook();
  expect(await post(message('/start'))).toBe(200);
  expect(await post(message('/help'))).toBe(200);
  expect(await post(message('hello'))).toBe(200);
  expect(telegram.callsOf('sendMessage')).toHaveLength(3);
});

it('refuses a wrong secret, a body that is no update and one that is too large', async () => {
  const { post, message, telegram } = await startWebhook();
  expect(await post(message('/start'), 'x'.repeat(40))).toBe(401);
  expect(await post(message('/start'), '')).toBe(401);
  expect(await post({ hello: 1 })).toBe(400);
  expect(await post(message('x'.repeat(300_000)))).toBe(413);
  expect(telegram.calls).toHaveLength(0);
});

it('confirms an update whose handler failed, and only that', async () => {
  const { post, message, telegram, redis } = await startWebhook();
  telegram.refuse['sendMessage'] = { error_code: 403, description: 'Forbidden: bot was blocked by the user' };
  expect(await post(message('/start'))).toBe(200);
  redis.state.failing = true;
  expect(await post(message('/start'))).toBeGreaterThanOrEqual(500);
});

it('polls outside hardened environments only, unless told to', () => {
  const production = { NODE_ENV: 'production' };
  expect(webhookOf(testConfig())).toBeNull();
  expect(webhookOf(testConfig({ ...production, TELEGRAM_ALLOW_POLLING: 'true' }))).toBeNull();
  expect(webhookOf(testConfig({ ...production, ...env }))).toMatchObject({ path: '/telegram/webhook' });
  expect(() => webhookOf(testConfig(production))).toThrow('TELEGRAM_ALLOW_POLLING');
  expect(() => webhookOf(testConfig({ ...env, TELEGRAM_WEBHOOK_SECRET: '' }))).toThrow('TELEGRAM_WEBHOOK_SECRET');
});
