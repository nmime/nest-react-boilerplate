import https from 'node:https';
import { createTestApp } from '@app/core/testing';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { entities } from '../features';
import { BotModule } from './bot.module';

describe('bot', () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase({ entities });
  });
  beforeEach(() => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '42:test');
    vi.spyOn(https, 'request').mockImplementation(() => {
      throw new Error('Telegram is away');
    });
  });
  afterAll(() => database?.close());

  it('starts and stops while Telegram is away', async () => {
    const bot = await createTestApp(BotModule);
    expect((await bot.inject('/ready')).statusCode).toBe(200);
    await expect.poll(() => https.request).toHaveBeenCalled();
    await bot.close();
  });

  it('takes updates only with the secret, and asks for them again while it cannot handle them', async () => {
    const secret = 's'.repeat(40);
    vi.stubEnv('TELEGRAM_WEBHOOK_URL', 'https://app.example.com/telegram/webhook');
    vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', secret);
    const bot = await createTestApp(BotModule);
    const post = async (headers = {}) => {
      const answer = await bot.inject({
        method: 'POST',
        url: '/telegram/webhook',
        headers,
        payload: { update_id: 1 },
      });
      return answer.statusCode;
    };
    expect(await post()).toBe(401);
    expect(await post({ 'x-telegram-bot-api-secret-token': secret })).toBe(503);
    await bot.close();
  });
});
