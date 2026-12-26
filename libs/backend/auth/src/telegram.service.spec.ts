import { sign } from '@tma.js/init-data-node';
import { describe, expect, it, vi } from 'vitest';
import { telegramAuthConfig } from './config';
import { maskEmail, readInitData, TelegramBotName } from './telegram.service';

const token = '1:bot-token';
const user = { id: 42, first_name: 'Ann', username: 'ann' };
const launch = (data = {}, at = new Date(), by = token) => sign({ user, ...data }, by, at);
const refused = expect.objectContaining({ code: 'sign_in_failed', status: 401 });
const reading = (initData: string) => () => readInitData(initData, token);

describe('launch data of the Mini App', () => {
  it('names the person when Telegram signed it just now', () => {
    expect(readInitData(launch(), token)).toMatchObject({ user, hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  it('is refused when old, changed, signed by another bot, or without a person', () => {
    expect(reading(launch({}, new Date(Date.now() - 301_000)))).toThrow(refused);
    expect(reading(launch().replace('42', '43'))).toThrow(refused);
    expect(reading(launch({}, new Date(), '2:other'))).toThrow(refused);
    expect(reading(launch({ user: undefined }))).toThrow(refused);
    expect(reading(launch({ user: { ...user, is_bot: true } }))).toThrow(refused);
    expect(reading('garbage')).toThrow(refused);
  });

  it('keeps its hash when the fields are reordered', () => {
    const initData = launch();
    const reordered = new URLSearchParams([...new URLSearchParams(initData)].toReversed()).toString();
    expect(readInitData(reordered, token).hash).toBe(readInitData(initData, token).hash);
  });
});

it('shows only the start and the domain of an address', () => {
  expect(['ann@example.com', 'a@example.com'].map(maskEmail)).toEqual(['a***@example.com', 'a***@example.com']);
});

describe('name of the bot', () => {
  const nameOf = (env: NodeJS.ProcessEnv) => new TelegramBotName(telegramAuthConfig.load(env));

  it('is not asked for while Telegram is off', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await nameOf({}).get()).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is asked for once, and after a failure not again at once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('fetch failed'));
    fetch.mockImplementation(async () => Response.json({ ok: true, result: { username: 'app_bot' } }));
    vi.stubGlobal('fetch', fetch);
    const name = nameOf({ TELEGRAM_BOT_TOKEN: token });
    expect(await name.get()).toBeNull();
    expect(await name.get()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 31_000);
    expect(await Promise.all([name.get(), name.get()])).toEqual(['app_bot', 'app_bot']);
    expect(await name.get()).toBe('app_bot');
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
