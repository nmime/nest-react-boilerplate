import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addressFor, type AuthApp, createAuthApp } from './testing/auth-app';
import { AuthThrottles } from './throttles';

describe('accounts with a password', () => {
  let auth: AuthApp;
  let email: string;
  let registration: { email: string; password: string; displayName: string; locale: string };
  beforeAll(async () => {
    auth = await createAuthApp();
  });
  beforeEach(() => {
    email = addressFor('ann');
    registration = { email, password: 'first password', displayName: 'Ann', locale: 'ru' };
  });
  afterEach(() => auth.database.clear());
  afterAll(() => auth?.close());

  it('has the tables the entities describe', async () => {
    expect(await auth.database.schemaDiff()).toBe('');
  });

  it('register, confirm, sign in, change the password: the old session is dead', async () => {
    const browser = auth.browser();
    expect(await browser.outcome('POST', '/auth/register', registration)).toEqual([204]);
    expect(await browser.signIn(email, 'wrong password')).toEqual([401, 'invalid_credentials']);
    expect(await browser.signIn(email, registration.password)).toEqual([403, 'email_not_verified']);

    const token = await auth.mailToken(email, 'verify-email');
    expect((await auth.mails(email))[0]).toMatchObject({ locale: 'ru', data: { displayName: 'Ann' } });
    expect(await browser.outcome('POST', '/auth/password/reset', { token, password: 'new password' })).toEqual([
      400,
      'token_invalid',
    ]);
    const { password } = registration;
    expect(await browser.outcome('POST', '/auth/email/verify', { token, password: 'wrong password' })).toEqual([
      401,
      'invalid_credentials',
    ]);
    const confirmed = await browser.send('POST', '/auth/email/verify', { token, password });
    expect(confirmed.json()).toMatchObject({ email, emailVerified: true });
    expect(await browser.isSignedIn()).toBe(true);
    expect(await browser.outcome('POST', '/auth/email/verify', { token, password })).toEqual([400, 'token_invalid']);

    expect(await browser.signIn(email, registration.password)).toEqual([200]);
    expect((await browser.send('GET', '/me')).json()).toMatchObject({
      email,
      emailVerified: true,
      hasPassword: true,
      locale: 'ru',
      roles: ['user'],
      permissions: [],
    });

    const other = auth.browser();
    await other.signIn(email, registration.password);
    const change = (currentPassword: string) =>
      browser.outcome('POST', '/me/password', { currentPassword, newPassword: 'second password' });
    expect(await change('wrong password')).toEqual([401, 'invalid_credentials']);
    expect(await change(registration.password)).toEqual([204]);
    expect([await browser.isSignedIn(), await other.isSignedIn()]).toEqual([true, false]);
    expect(await other.signIn(email, registration.password)).toEqual([401, 'invalid_credentials']);
    expect(await other.signIn(email, 'second password')).toEqual([200]);
    expect((await auth.mails(email)).at(-1)?.template).toBe('password-changed');
  });

  it('stores neither passwords nor tokens', async () => {
    const user = await auth.addUser('ann', ['user'], email);
    const browser = auth.browser();
    await browser.signIn(user.email);
    await browser.send('POST', '/auth/password/forgot', { email });
    const secrets = [
      auth.password,
      browser.cookies.session ?? 'missing',
      await auth.mailToken(email, 'reset-password'),
    ];
    const stored = JSON.stringify([
      await auth.query('select * from user_passwords'),
      await auth.query('select * from sessions'),
      await auth.query('select * from one_time_tokens'),
    ]);
    for (const secret of secrets) expect(stored).not.toContain(secret);
  });

  it('does not tell who has an account', async () => {
    await auth.addUser('ann', ['user'], email);
    const browser = auth.browser();
    const again = { ...registration, displayName: 'Mallory', password: 'taken over' };
    expect(await browser.outcome('POST', '/auth/register', again)).toEqual([204]);
    expect(await auth.mails(email)).toMatchObject([
      { template: 'account-exists', locale: 'en', data: { displayName: 'ann' } },
    ]);
    expect(await browser.signIn(email, 'taken over')).toEqual([401, 'invalid_credentials']);
    expect(await browser.signIn(email)).toEqual([200]);

    const nobody = addressFor('nobody');
    for (const path of ['/auth/password/forgot', '/auth/email/resend']) {
      expect(await browser.outcome('POST', path, { email: nobody })).toEqual([204]);
    }
    expect(await auth.mails(nobody)).toEqual([]);
    expect(await browser.signIn(nobody)).toEqual([401, 'invalid_credentials']);
  });

  it('gives nothing to somebody who registered the address of another person', async () => {
    const stranger = auth.browser();
    await stranger.send('POST', '/auth/register', registration);
    const owner = auth.browser();
    const token = await auth.mailToken(email, 'verify-email');
    expect(await owner.outcome('POST', '/auth/email/verify', { token, password: 'my own password' })).toEqual([
      401,
      'invalid_credentials',
    ]);
    expect(await stranger.signIn(email, registration.password)).toEqual([403, 'email_not_verified']);

    await owner.send('POST', '/auth/password/forgot', { email });
    const body = { token: await auth.mailToken(email, 'reset-password'), password: 'my own password' };
    expect(await owner.outcome('POST', '/auth/password/reset', body)).toEqual([204]);
    expect(await stranger.signIn(email, registration.password)).toEqual([401, 'invalid_credentials']);
    expect(await stranger.outcome('POST', '/auth/email/verify', { token, password: registration.password })).toEqual([
      400,
      'token_invalid',
    ]);
    expect(await owner.signIn(email, 'my own password')).toEqual([200]);
  });

  it('one address registered twice at the same moment is one account', async () => {
    const answers = await Promise.all(
      [1, 2, 3].map(() => auth.browser().outcome('POST', '/auth/register', registration)),
    );
    expect(answers).toEqual([[204], [204], [204]]);
    expect(await auth.query('select id from users')).toHaveLength(1);
    expect((await auth.mails(email)).map(({ template }) => template).sort()).toEqual([
      'account-exists',
      'account-exists',
      'verify-email',
    ]);
  });

  it('a reset link works once, only the newest one, and ends every session', async () => {
    const browser = auth.browser();
    await browser.send('POST', '/auth/register', registration);
    const forgot = () => browser.send('POST', '/auth/password/forgot', { email });
    await forgot();
    const older = await auth.mailToken(email, 'reset-password');
    await forgot();
    const token = await auth.mailToken(email, 'reset-password');

    const reset = (value: string) =>
      auth.browser().outcome('POST', '/auth/password/reset', { token: value, password: 'reset password' });
    expect(await reset(older)).toEqual([400, 'token_invalid']);
    const uses = await Promise.all([reset(token), reset(token)]);
    expect(uses.map(([status]) => status).sort()).toEqual([204, 400]);

    // The link proved the address, and the e-mail about the registration is void.
    expect(await browser.signIn(email, 'reset password')).toEqual([200]);
    const verification = await auth.mailToken(email, 'verify-email');
    expect(
      await browser.outcome('POST', '/auth/email/verify', { token: verification, password: 'reset password' }),
    ).toEqual([400, 'token_invalid']);

    await forgot();
    await reset(await auth.mailToken(email, 'reset-password'));
    expect(await browser.isSignedIn()).toBe(false);
  });

  it('refuses an expired link', async () => {
    await auth.addUser('ann', ['user'], email);
    await auth.browser().send('POST', '/auth/password/forgot', { email });
    const [row] = await auth.query<{ minutes: number }>(
      'select round(extract(epoch from expires_at - created_at) / 60)::int as minutes from one_time_tokens',
    );
    expect(row?.minutes).toBe(60);
    await auth.query(`update one_time_tokens set expires_at = now() - interval '1 second'`);
    const body = { token: await auth.mailToken(email, 'reset-password'), password: 'reset password' };
    expect(await auth.browser().outcome('POST', '/auth/password/reset', body)).toEqual([400, 'token_invalid']);
  });

  it('limits guesses per address and account, and e-mails per recipient', async () => {
    const bob = await auth.addUser('bob');
    const guesser = auth.browser();
    const guess = () => guesser.signIn(bob.email, 'wrong password');
    for (let count = 0; count < 9; count += 1) await guess();
    expect(await guesser.signIn(bob.email)).toEqual([200]);
    for (let count = 0; count < 10; count += 1) expect(await guess()).toEqual([401, 'invalid_credentials']);
    expect(await guess()).toEqual([429, 'rate_limited']);
    expect(await guesser.signIn(bob.email)).toEqual([429, 'rate_limited']);
    expect(await auth.browser().signIn(bob.email)).toEqual([200]);

    // The same account from many clients at once.
    const throttles = auth.app.get(AuthThrottles);
    const carol = await auth.addUser('carol');
    for (let count = 0; count < 100; count += 1) await throttles.login(carol.email, `10.9.8.${count}`);
    expect(await auth.browser().signIn(carol.email)).toEqual([429, 'rate_limited']);

    const target = addressFor('nobody');
    const forgot = () => auth.browser().outcome('POST', '/auth/password/forgot', { email: target });
    for (let count = 0; count < 5; count += 1) expect(await forgot()).toEqual([204]);
    expect(await forgot()).toEqual([429, 'rate_limited']);
  });

  it('changes name and language', async () => {
    await auth.addUser('ann', ['user'], email);
    const browser = auth.browser();
    await browser.signIn(email);
    const answer = await browser.send('PATCH', '/me', { displayName: ' Ann B. ' });
    expect(answer.json()).toMatchObject({ displayName: 'Ann B.', locale: 'en' });
    expect((await browser.send('PATCH', '/me', { locale: 'ru' })).json()).toMatchObject({
      displayName: 'Ann B.',
      locale: 'ru',
    });
  });
});
