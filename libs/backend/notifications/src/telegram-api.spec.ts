import { PermanentFailure, RetryLater } from '@app/jobs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TelegramApi } from './telegram-api';

const token = '123:secret-token';
const config = { SMTP_URL: '', MAIL_FROM: '', TELEGRAM_BOT_TOKEN: token };

describe('TelegramApi', () => {
  const request = vi.fn<typeof fetch>();
  const answer = (status: number, body: object) =>
    request.mockImplementation(async () => Response.json(body, { status }));
  const send = (api: TelegramApi, chat: number | string, signal?: AbortSignal) =>
    api.call('sendMessage', { chat_id: `${chat}`, text: 'hi' }, signal);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', request.mockReset());
    answer(200, { ok: true, result: {} });
  });
  afterEach(() => vi.useRealTimers());

  it('sends no more than 30 messages in a second', async () => {
    const api = new TelegramApi(config);
    const all = Promise.all(Array.from({ length: 60 }, (_, chat) => send(api, chat)));
    await vi.advanceTimersByTimeAsync(990);
    expect(request).toHaveBeenCalledTimes(30);
    await vi.advanceTimersByTimeAsync(1000);
    await all;
    expect(request).toHaveBeenCalledTimes(60);
  });

  it('sends one message a second to a chat, without holding up the others', async () => {
    const api = new TelegramApi(config);
    await send(api, 1);
    await expect(send(api, 1)).rejects.toMatchObject({ name: 'RetryLater', delayMs: 1000 });
    const other = send(api, 2);
    await vi.advanceTimersByTimeAsync(34);
    await other;
    await vi.advanceTimersByTimeAsync(966);
    await send(api, 1);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('stops all messages of the process for as long as Telegram asks', async () => {
    const api = new TelegramApi(config);
    answer(429, { ok: false, description: 'Too Many Requests', parameters: { retry_after: 7 } });
    const first = expect(send(api, 1)).rejects.toMatchObject({ name: 'RetryLater', delayMs: 7000 });
    const waiting = expect(send(api, 2)).rejects.toBeInstanceOf(RetryLater);
    await vi.advanceTimersByTimeAsync(40);
    await Promise.all([first, waiting]);
    await expect(send(api, 3)).rejects.toBeInstanceOf(RetryLater);
    expect(request).toHaveBeenCalledTimes(1);

    answer(200, { ok: true });
    await vi.advanceTimersByTimeAsync(7000);
    await send(api, 3);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([
    [403, 'Forbidden: bot was blocked by the user'],
    [400, 'Bad Request: chat not found'],
  ])('gives up after %i %s', async (status, description) => {
    answer(status, { ok: false, description });
    await expect(send(new TelegramApi(config), 1)).rejects.toEqual(
      new PermanentFailure(`Telegram answered ${status}: ${description}`),
    );
  });

  it.each([401, 500])('tries again after %i, and never shows the token', async (status) => {
    answer(status, { ok: false });
    const error: Error = await send(new TelegramApi(config), 1).then(
      () => expect.unreachable(),
      (reason) => reason,
    );
    expect(error).not.toBeInstanceOf(PermanentFailure);
    expect(`${error.stack} ${JSON.stringify(error)}`).not.toContain('secret-token');
  });

  it('does not send for a job that was given up while it waited', async () => {
    const api = new TelegramApi(config);
    const job = new AbortController();
    await send(api, 1);
    const late = expect(send(api, 2, job.signal)).rejects.toThrow('timeout');
    job.abort(new Error('timeout'));
    await vi.advanceTimersByTimeAsync(40);
    await late;
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('gives up without a token', async () => {
    const api = new TelegramApi({ ...config, TELEGRAM_BOT_TOKEN: undefined });
    await expect(send(api, 1)).rejects.toBeInstanceOf(PermanentFailure);
  });
});
