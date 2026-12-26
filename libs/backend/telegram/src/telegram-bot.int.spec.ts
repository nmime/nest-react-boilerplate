import { authEntities, TelegramAccounts, User } from '@app/auth';
import { CoreModule, Redis } from '@app/core';
import { DatabaseModule, newId, sql } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { jobsEntities } from '@app/jobs';
import { Test, type TestingModule } from '@nestjs/testing';
import { Bot } from 'grammy';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createBot } from './bot';
import { BotAccounts } from './bot-accounts';
import en from './i18n/en.json';
import ru from './i18n/ru.json';
import { TelegramBotModule } from './telegram-bot.module';
import { fakeTelegram, fakeUpdates, testConfig } from './testing/bot-fixture';
import { UpdateProcessor } from './update-processor';

const entities = [...authEntities, ...jobsEntities];
const telegram = fakeTelegram();
let database: TestDatabase;
let app: TestingModule;

beforeAll(async () => {
  process.env.TELEGRAM_BOT_TOKEN = '42:test';
  database = await createTestDatabase({ entities });
  app = await Test.createTestingModule({
    imports: [CoreModule.forRoot({ name: 'test' }), DatabaseModule.forRoot({ entities }), TelegramBotModule],
  })
    .overrideProvider(Bot)
    .useFactory({
      inject: [BotAccounts, Redis],
      factory: (accounts: BotAccounts, redis: Redis) => {
        const bot = createBot(testConfig(), accounts, redis);
        bot.api.config.use(telegram.transport);
        return bot;
      },
    })
    .compile();
});
afterAll(async () => {
  await app?.close();
  await database?.close();
});

it('connects an account through its link once and only after a confirmation, then speaks and changes its language', async () => {
  const id = newId();
  await database.em().insert(User, { id, email: 'ann@example.com', displayName: 'Ann', locale: 'ru', roles: ['user'] });
  telegram.results['getMe'] = { id: Date.now(), is_bot: true, first_name: 'Bot', username: 'test_bot' };
  const updates = app.get(UpdateProcessor);
  const { message, press } = fakeUpdates();
  // The link holds the name of the bot, which the accounts ask Telegram for.
  vi.stubGlobal('fetch', async () => Response.json({ ok: true, result: { username: 'test_bot' } }));
  const { url } = await app.get(TelegramAccounts, { strict: false }).createLink(id);
  vi.unstubAllGlobals();
  const start = `/start ${new URL(url).searchParams.get('start')}`;
  const lastText = () => telegram.callsOf('sendMessage', 'editMessageText').at(-1)?.['text'];

  await updates.accept(message(start));
  expect(lastText()).toContain('\n\nAnn\na***@example.com\n\n');
  expect(await sql(database.em(), 'select id from user_identities')).toEqual([]);
  await updates.accept(press(start.replace('/start link_', 'link:')));
  expect(lastText()).toBe(ru['link.done']);
  await updates.accept(message(start));
  expect(lastText()).toBe(ru['link.invalid']);

  await updates.accept(press('language:en'));
  expect(lastText()).toBe(en['language.changed']);
  expect(await database.em().findOneOrFail(User, { id })).toMatchObject({ locale: 'en' });
});
