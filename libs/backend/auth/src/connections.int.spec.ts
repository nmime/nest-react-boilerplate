import { randomInt } from 'node:crypto';
import { sign } from '@tma.js/init-data-node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addressFor, type AuthApp, createAuthApp } from './testing/auth-app';
import { createFakeProvider } from './testing/fake-provider';
import { TelegramAccounts } from './telegram.service';

const botToken = '1:bot-token';
const person = (id = randomInt(2 ** 40)) => ({ id, first_name: 'Ann', username: 'ann', language_code: 'ru-RU' });
const launch = (user = person()) => ({ initData: sign({ user, query_id: crypto.randomUUID() }, botToken, new Date()) });
const count = { users: 'select id from users', identities: 'select id from user_identities' };

describe('ways to sign in', () => {
  let auth: AuthApp;
  let google: ReturnType<typeof createFakeProvider>;
  beforeAll(async () => {
    process.env.TELEGRAM_BOT_TOKEN = botToken;
    process.env.GOOGLE_CLIENT_ID = 'id';
    process.env.GOOGLE_CLIENT_SECRET = 'secret';
    google = createFakeProvider('https://accounts.google.com', { id: 'id', secret: 'secret' });
    auth = await createAuthApp();
  });
  beforeEach(() => {
    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) =>
      String(input).endsWith('/getMe')
        ? Promise.resolve(Response.json({ ok: true, result: { username: 'app_bot' } }))
        : google.fetch(input, init),
    );
  });
  afterEach(() => auth.database.clear());
  afterAll(async () => {
    vi.unstubAllGlobals();
    await auth?.close();
  });

  type Client = ReturnType<AuthApp['browser']>;
  const openApp = (browser: Client, body = launch()) => browser.outcome('POST', '/auth/telegram/mini-app', body);
  const rows = async (query: string) => (await auth.query(query)).length;
  const withGoogle = async (browser: Client, claims: object, start = '/auth/providers/google/start') => {
    const { authorizationUrl } = (await browser.send('POST', start, { returnTo: '/settings' })).json();
    const query = new URLSearchParams(google.approve(authorizationUrl, { sub: 'g-1', ...claims }));
    const answer = await browser.send('GET', `/auth/providers/google/callback?${query}`);
    expect(answer.statusCode).toBe(302);
    return String(answer.headers.location).replace('http://localhost:5173', '');
  };

  it('offers what is configured', async () => {
    expect((await auth.browser().send('GET', '/auth/options')).json()).toEqual({
      providers: ['google'],
      telegramBot: 'app_bot',
    });
  });

  describe('Telegram Mini App', () => {
    it('creates one account however many launches come at once', async () => {
      const user = person();
      const answers = await Promise.all([1, 2, 3, 4].map(() => openApp(auth.browser(), launch(user))));
      expect(answers).toEqual([[200], [200], [200], [200]]);
      expect([await rows(count.users), await rows(count.identities)]).toEqual([1, 1]);

      const browser = auth.browser();
      await openApp(browser, launch(user));
      expect((await browser.send('GET', '/me')).json()).toMatchObject({
        email: null,
        displayName: 'Ann',
        locale: 'ru',
        hasPassword: false,
      });
    });

    it('accepts launch data once, and keeps blocked people out', async () => {
      const body = launch();
      const answers = await Promise.all([openApp(auth.browser(), body), openApp(auth.browser(), body)]);
      expect(answers.toSorted()).toEqual([[200], [401, 'sign_in_failed']]);

      const user = person();
      await openApp(auth.browser(), launch(user));
      await auth.query(`update users set status = 'blocked'`);
      expect(await openApp(auth.browser(), launch(user))).toEqual([403, 'account_blocked']);
    });

    it('cannot lose its only way in, or get a password without an address', async () => {
      const browser = auth.browser();
      await openApp(browser);
      expect(await browser.outcome('DELETE', '/me/connections/telegram')).toEqual([409, 'last_sign_in_method']);
      expect(await browser.outcome('POST', '/me/password', { newPassword: 'some password' })).toEqual([
        400,
        'bad_request',
      ]);
    });
  });

  describe('link through the bot', () => {
    const link = (linkToken: string, telegramUser = person()) =>
      auth.database.em().transactional((em) => auth.app.get(TelegramAccounts).link(em, { linkToken, telegramUser }));
    const createLink = async (browser: Client) => {
      const url = new URL((await browser.send('POST', '/me/connections/telegram/link')).json().url);
      expect(url.origin + url.pathname).toBe('https://t.me/app_bot');
      return url.searchParams.get('start')?.replace(/^link_/, '') ?? '';
    };
    const invalid = expect.objectContaining({ code: 'token_invalid' });
    const inUse = expect.objectContaining({ code: 'identity_in_use' });

    it('connects the account that made the link, once', async () => {
      const ann = await auth.addUser('ann');
      const browser = auth.browser();
      await browser.signIn(ann.email);
      const older = await createLink(browser);
      const token = await createLink(browser);
      await expect(link(older)).rejects.toEqual(invalid);

      const preview = () => auth.app.get(TelegramAccounts).preview(auth.database.em(), token);
      expect(await preview()).toEqual({ displayName: 'ann', email: 'a***@example.com' });
      await expect(auth.app.get(TelegramAccounts).preview(auth.database.em(), older)).rejects.toEqual(invalid);
      expect(await rows(count.identities)).toBe(0);

      const user = person();
      expect(await link(token, user)).toEqual({ userId: ann.id, displayName: 'ann', locale: 'en' });
      await expect(link(token, user)).rejects.toEqual(invalid);
      await expect(preview()).rejects.toEqual(invalid);
      expect((await browser.send('GET', '/me/connections')).json().items).toEqual([
        { provider: 'telegram', label: '@ann', createdAt: expect.any(String) },
      ]);
      expect(await auth.app.get(TelegramAccounts).find(auth.database.em(), user.id)).toMatchObject({ id: ann.id });

      const phone = auth.browser();
      await openApp(phone, launch(user));
      expect((await phone.send('GET', '/me')).json()).toMatchObject({ id: ann.id });
      expect(await browser.outcome('DELETE', '/me/connections/telegram')).toEqual([204]);
    });

    it('does not take a Telegram account from somebody else, and the link stays usable', async () => {
      const [user, ann] = [person(), await auth.addUser('ann')];
      await openApp(auth.browser(), launch(user));
      const browser = auth.browser();
      await browser.signIn(ann.email);
      const token = await createLink(browser);
      await expect(link(token, user)).rejects.toEqual(inUse);
      await link(token);
      await expect(link(await createLink(browser))).rejects.toEqual(inUse);
    });
  });

  describe('provider', () => {
    const verified = { email: 'ann@example.com', email_verified: true, name: 'Ann' };

    it('creates an account, then finds it again', async () => {
      const browser = auth.browser();
      expect(await withGoogle(browser, verified)).toBe('/settings');
      const me = (await browser.send('GET', '/me')).json();
      expect(me).toMatchObject({ email: 'ann@example.com', emailVerified: true, hasPassword: false });
      const later = auth.browser();
      await withGoogle(later, { ...verified, email: 'new@example.com' });
      expect((await later.send('GET', '/me')).json().id).toBe(me.id);
    });

    it('joins an account with a confirmed address when the provider confirmed it too', async () => {
      const ann = await auth.addUser('ann', ['user'], verified.email);
      const refused = '/sign-in?error=email_not_verified&returnTo=%2Fsettings';
      const browser = auth.browser();
      expect(await withGoogle(browser, { ...verified, email_verified: false })).toBe(refused);
      expect([await browser.isSignedIn(), await rows(count.identities)]).toEqual([false, 0]);

      const phone = auth.browser();
      expect(await Promise.all([withGoogle(browser, verified), withGoogle(phone, verified)])).toEqual([
        '/settings',
        '/settings',
      ]);
      expect((await browser.send('GET', '/me')).json()).toMatchObject({ id: ann.id, hasPassword: true });
      expect((await phone.send('GET', '/me')).json().id).toBe(ann.id);
    });

    it('takes an account whose address nobody confirmed away from whoever registered it', async () => {
      const email = addressFor('ann');
      const claims = { ...verified, email };
      const stranger = auth.browser();
      const password = 'password of a stranger';
      await stranger.send('POST', '/auth/register', { email, password, displayName: 'Ann' });
      await stranger.send('POST', '/auth/password/forgot', { email });
      const token = await auth.mailToken(email, 'verify-email');

      const browser = auth.browser();
      expect(await withGoogle(browser, { ...claims, email_verified: false })).toContain('error=email_not_verified');
      expect(await withGoogle(browser, claims)).toBe('/settings');
      expect((await browser.send('GET', '/me')).json()).toMatchObject({
        email,
        emailVerified: true,
        hasPassword: false,
      });
      expect(await auth.query('select credential_revision as revision from users')).toEqual([{ revision: 1 }]);
      expect(await rows('select id from one_time_tokens')).toBe(0);
      expect(await stranger.signIn(email, password)).toEqual([401, 'invalid_credentials']);
      expect(await stranger.outcome('POST', '/auth/email/verify', { token, password })).toEqual([400, 'token_invalid']);
    });

    it('keeps an unconfirmed address of the provider out of the new account', async () => {
      const browser = auth.browser();
      await withGoogle(browser, { ...verified, email_verified: false });
      expect((await browser.send('GET', '/me')).json()).toMatchObject({ email: null, emailVerified: false });
    });

    it('is linked to the session that started, and not when another account has it', async () => {
      const start = '/me/connections/google/start';
      const [ann, bob] = [await auth.addUser('ann'), await auth.addUser('bob')];
      const browser = auth.browser();
      expect((await browser.send('POST', start)).statusCode).toBe(401);
      await browser.signIn(ann.email);
      expect(await withGoogle(browser, { email: 'other@example.com', name: 'Ann' }, start)).toBe('/settings');
      expect((await browser.send('GET', '/me/connections')).json().items).toMatchObject([
        { provider: 'google', label: 'other@example.com' },
      ]);

      await browser.signIn(bob.email);
      expect(await withGoogle(browser, {}, start)).toBe('/settings?error=identity_in_use');
      expect(await rows(count.identities)).toBe(1);
    });
  });
});
