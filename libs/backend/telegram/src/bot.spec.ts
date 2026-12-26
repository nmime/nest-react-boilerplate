import { badRequest, conflict } from '@app/core';
import { catalogProblems } from '@app/i18n';
import { describe, expect, it, vi } from 'vitest';
import en from './i18n/en.json';
import ru from './i18n/ru.json';
import { createBotFixture, person } from './testing/bot-fixture';

const appButton = (text: string) => ({ inline_keyboard: [[{ text, web_app: { url: 'https://app.example.com' } }]] });

it('has the same messages in every language', () => {
  expect(catalogProblems(en, ru)).toEqual([]);
});

describe('commands', () => {
  it('opens the app from /start in the language of Telegram', async () => {
    const { processor, message, telegram } = createBotFixture();
    await processor.accept(message('/start', { from: { ...person, language_code: 'ru' } }));
    expect(telegram.callsOf('sendMessage')).toEqual([
      expect.objectContaining({
        chat_id: 7,
        text: expect.stringContaining('Добро'),
        reply_markup: appButton(ru.open_app),
      }),
    ]);
  });

  it('prefers the language of the account', async () => {
    const { processor, message, telegram } = createBotFixture({ known: { 7: 'ru' } });
    await processor.accept(message('/help'));
    expect(telegram.callsOf('sendMessage')[0]?.['text']).toContain('/language - Сменить язык');
  });

  it('still answers when the account cannot be read', async () => {
    const { accounts, processor, message, telegram } = createBotFixture();
    accounts.localeOf = () => Promise.reject(new Error('no database'));
    await processor.accept(message('/help'));
    expect(telegram.callsOf('sendMessage')).toHaveLength(1);
  });

  it('has no app button when the app is not on https', async () => {
    const { processor, message, telegram } = createBotFixture({ env: { PUBLIC_URL: 'http://localhost:5173' } });
    await processor.accept(message('/start'));
    expect(telegram.callsOf('sendMessage')[0]?.['reply_markup']).toBeUndefined();
  });

  it('explains itself after any other text, but stays silent in groups', async () => {
    const { processor, message, telegram } = createBotFixture();
    await processor.accept(message('hello'));
    await processor.accept(message('/start', { type: 'group' }));
    expect(telegram.callsOf('sendMessage').map((call) => call['text'])).toEqual([en.unknown_message]);
  });
});

describe('link to an account', () => {
  const token = 'abc-_1'.padEnd(43, 'x');

  it('is made only after the person has seen the account and confirmed', async () => {
    const known: Record<number, 'en' | 'ru'> = {};
    const { accounts, processor, message, press, telegram } = createBotFixture({ known });
    const preview = vi.spyOn(accounts, 'preview');
    const link = vi.spyOn(accounts, 'link').mockImplementation(async () => {
      known[7] = 'ru';
    });
    await processor.accept(message(`/start link_${token}`));
    expect(preview).toHaveBeenCalledWith(token);
    expect(link).not.toHaveBeenCalled();
    const [question] = telegram.callsOf('sendMessage');
    expect(question?.['text']).toContain('\n\nAnn B.\na***@example.com\n\n');
    expect(question?.['reply_markup']).toEqual({
      inline_keyboard: [
        [
          { text: en['link.confirm'], callback_data: `link:${token}` },
          { text: en['link.cancel'], callback_data: 'link-cancel' },
        ],
      ],
    });

    await processor.accept(press(`link:${token}`));
    expect(link).toHaveBeenCalledExactlyOnceWith(token, person);
    expect(telegram.callsOf('editMessageText')).toMatchObject([
      { text: ru['link.done'], reply_markup: appButton(ru.open_app) },
    ]);
  });

  it('is not made when the person cancels', async () => {
    const { accounts, processor, press, telegram } = createBotFixture();
    const link = vi.spyOn(accounts, 'link');
    await processor.accept(press('link-cancel'));
    expect(link).not.toHaveBeenCalled();
    expect(telegram.callsOf('editMessageText')).toEqual([
      expect.objectContaining({ text: en['link.canceled'], reply_markup: undefined }),
    ]);
  });

  it('is refused before the question when the token is not valid', async () => {
    const { accounts, processor, message, telegram } = createBotFixture();
    accounts.preview = () => Promise.reject(badRequest(undefined, 'token_invalid'));
    await processor.accept(message('/start link_old'));
    expect(telegram.callsOf('sendMessage').map((call) => call['text'])).toEqual([en['link.invalid']]);
  });

  it.each([
    [badRequest(undefined, 'token_invalid'), en['link.invalid']],
    [conflict(undefined, 'identity_in_use'), en['link.taken']],
  ])('is checked again on confirmation: %s', async (error, text) => {
    const { accounts, processor, press, telegram } = createBotFixture();
    accounts.link = () => Promise.reject(error);
    await processor.accept(press(`link:${token}`));
    expect(telegram.callsOf('editMessageText').map((call) => call['text'])).toEqual([text]);
  });

  it('keeps its buttons after an unexpected failure', async () => {
    const { accounts, processor, message, press, telegram } = createBotFixture();
    accounts.preview = () => Promise.reject(new Error('no database'));
    accounts.link = () => Promise.reject(new Error('no database'));
    await processor.accept(message(`/start link_${token}`));
    expect(telegram.callsOf('sendMessage').map((call) => call['text'])).toEqual([en.failed]);
    await processor.accept(press(`link:${token}`));
    expect(telegram.callsOf('answerCallbackQuery').map((call) => call['text'])).toEqual([en.failed]);
    expect(telegram.callsOf('editMessageText')).toEqual([]);
  });
});

describe('/language', () => {
  it('changes the language of the account with one press', async () => {
    const known: Record<number, 'en' | 'ru'> = { 7: 'en' };
    const { processor, message, press, telegram } = createBotFixture({ known });
    await processor.accept(message('/language'));
    expect(telegram.callsOf('sendMessage')[0]?.['reply_markup']).toEqual({
      inline_keyboard: [
        [{ text: '✓ English', callback_data: 'language:en' }],
        [{ text: 'Русский', callback_data: 'language:ru' }],
      ],
    });

    await processor.accept(press('language:ru'));
    expect(known[7]).toBe('ru');
    expect(telegram.callsOf('editMessageText')[0]?.['text']).toBe(ru['language.changed']);
    expect(telegram.callsOf('answerCallbackQuery')).toHaveLength(1);
  });

  it('sends somebody without an account to the app', async () => {
    const { processor, message, press, telegram } = createBotFixture();
    await processor.accept(message('/language'));
    await processor.accept(press('language:ru'));
    expect(telegram.callsOf('sendMessage')[0]?.['text']).toBe(en['language.no_account']);
    expect(telegram.callsOf('answerCallbackQuery')[0]?.['text']).toBe(en['language.no_account']);
  });

  it('ignores "not modified" and sends a new message when the old one cannot be edited', async () => {
    const { processor, press, telegram } = createBotFixture({ known: { 7: 'en' } });
    telegram.refuse['editMessageText'] = { error_code: 400, description: 'Bad Request: message is not modified: same' };
    await processor.accept(press('language:en'));
    expect(telegram.callsOf('sendMessage')).toHaveLength(0);

    telegram.refuse['editMessageText'] = { error_code: 400, description: "Bad Request: message can't be edited" };
    await processor.accept(press('language:en'));
    expect(telegram.callsOf('sendMessage')).toHaveLength(1);
    expect(telegram.callsOf('answerCallbackQuery').map((call) => call['text'])).toEqual([undefined, undefined]);
  });
});

describe('buttons', () => {
  it.each(['old:thing', 'language:xx', 'link:', ''])('calls the menu outdated for "%s"', async (data) => {
    const { processor, press, telegram } = createBotFixture({ known: { 7: 'en' } });
    await processor.accept(press(data));
    expect(telegram.callsOf('answerCallbackQuery').map((call) => call['text'])).toEqual([en.menu_outdated]);
  });

  it('answers once when the handler fails', async () => {
    const { accounts, processor, press, telegram } = createBotFixture({ known: { 7: 'en' } });
    accounts.setLocale = () => Promise.reject(new Error('no database'));
    await processor.accept(press('language:ru'));
    expect(telegram.callsOf('answerCallbackQuery').map((call) => call['text'])).toEqual([en.failed]);
  });
});

it('answers a flood with one warning, but still answers every button', async () => {
  const { processor, message, press, telegram } = createBotFixture();
  for (let sent = 0; sent < 25; sent += 1) await processor.accept(message('hello'));
  const texts = telegram.callsOf('sendMessage').map((call) => call['text']);
  expect(texts).toHaveLength(21);
  expect(texts.filter((text) => text === en.slow_down)).toHaveLength(1);

  await processor.accept(press('language:en'));
  expect(telegram.callsOf('answerCallbackQuery').map((call) => call['text'])).toEqual([en.slow_down]);
});
