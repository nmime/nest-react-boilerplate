import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PurgeExpiredTask } from './cleanup.task';
import { type AuthApp, createAuthApp } from './testing/auth-app';

describe('sessions', () => {
  let auth: AuthApp;
  beforeAll(async () => {
    auth = await createAuthApp();
  });
  afterEach(() => auth.database.clear());
  afterAll(() => auth?.close());

  let ann: Awaited<ReturnType<AuthApp['addUser']>>;
  beforeEach(async () => {
    ann = await auth.addUser('ann');
  });
  const signedIn = async (email = ann.email) => {
    const browser = auth.browser();
    expect(await browser.signIn(email)).toEqual([200]);
    return browser;
  };
  const list = async (browser: Awaited<ReturnType<typeof signedIn>>) =>
    (await browser.send('GET', '/me/sessions')).json().items as { id: string; current: boolean; userAgent: string }[];

  it('start anew on every sign-in; the previous one of the browser ends', async () => {
    const browser = await signedIn();
    const first = browser.cookies.session ?? '';
    await browser.signIn(ann.email);
    expect(browser.cookies.session).not.toBe(first);
    const stolen = auth.browser();
    stolen.cookies = { session: first };
    expect(await stolen.isSignedIn()).toBe(false);
    expect(await list(browser)).toHaveLength(1);
  });

  it('can be listed and ended', async () => {
    const [browser, second, third] = [await signedIn(), await signedIn(), await signedIn()];
    const sessions = await list(browser);
    expect(sessions.map(({ current }) => current).filter(Boolean)).toHaveLength(1);
    expect(JSON.stringify(sessions)).not.toMatch(/token|revision/i);

    const [own] = await list(second).then((items) => items.filter(({ current }) => current));
    const bob = await signedIn((await auth.addUser('bob')).email);
    expect(await bob.outcome('DELETE', `/me/sessions/${own?.id}`)).toEqual([404, 'not_found']);
    expect(await browser.outcome('DELETE', `/me/sessions/${own?.id}`)).toEqual([204]);
    expect([await second.isSignedIn(), await third.isSignedIn()]).toEqual([false, true]);
    expect(await browser.outcome('POST', '/me/sessions/revoke-others')).toEqual([204]);
    expect([await third.isSignedIn(), await browser.isSignedIn(), await bob.isSignedIn()]).toEqual([false, true, true]);

    expect(await browser.outcome('POST', '/auth/logout')).toEqual([204]);
    expect(browser.cookies).toEqual({});
    expect(await browser.outcome('POST', '/auth/logout')).toEqual([204]);
  });

  it('slide, but are written at most every five minutes', async () => {
    const browser = await signedIn();
    const age = (minutes: number) =>
      auth.query(
        `update sessions set last_seen_at = now() - ? * interval '1 minute', expires_at = now() + interval '1 day'`,
        [minutes],
      );
    const daysLeft = async () => {
      const [row] = await auth.query<{ days: number }>(
        'select round(extract(epoch from expires_at - now()) / 86400)::int as days from sessions',
      );
      return row?.days;
    };
    await age(4);
    await browser.isSignedIn();
    expect(await daysLeft()).toBe(1);
    await age(6);
    await browser.isSignedIn();
    expect(await daysLeft()).toBe(30);
  });

  it.each([
    ['expired', `update sessions set expires_at = now()`],
    ['older than the credentials', 'update users set credential_revision = credential_revision + 1'],
    ['of a blocked account', `update users set status = 'blocked'`],
  ])('are worthless when %s', async (_, change) => {
    const browser = await signedIn();
    await auth.query(change);
    expect(await browser.outcome('GET', '/me')).toEqual([401, 'unauthorized']);
  });

  it('keep a bounded user agent, and leave the table once they expired', async () => {
    const headers = { 'user-agent': 'x'.repeat(5000) };
    const payload = { email: ann.email, password: auth.password };
    await auth.app.inject({ method: 'POST', url: '/api/auth/login', payload, headers });
    const [row] = await auth.query<{ length: number }>('select length(user_agent) as length from sessions');
    expect(row?.length).toBe(256);

    await auth.query(`update sessions set expires_at = now() - interval '1 second'`);
    const browser = await signedIn();
    await browser.send('POST', '/auth/password/forgot', { email: ann.email });
    await auth.query(`update one_time_tokens set expires_at = now() - interval '1 second'`);
    await new PurgeExpiredTask(auth.database.em()).run(AbortSignal.timeout(5000));
    expect(await auth.query('select user_id as id from sessions')).toEqual([{ id: ann.id }]);
    expect(await auth.query('select id from one_time_tokens')).toEqual([]);
    expect(await browser.isSignedIn()).toBe(true);
  });
});
