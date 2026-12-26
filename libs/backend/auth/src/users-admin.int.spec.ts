import type { Role } from '@app/contracts';
import { newId } from '@app/database';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { grantRole, seedUsers } from './cli';
import { type AuthApp, createAuthApp } from './testing/auth-app';

const reason = 'because of a test';

describe('administration of users', () => {
  let auth: AuthApp;
  beforeAll(async () => {
    auth = await createAuthApp();
  });
  afterEach(() => auth.database.clear());
  afterAll(() => auth?.close());

  const signedIn = async (name: string, roles?: Role[]) => {
    const user = await auth.addUser(name, roles);
    const browser = auth.browser();
    expect(await browser.signIn(user.email)).toEqual([200]);
    return Object.assign(browser, user);
  };
  const events = () =>
    auth.query(
      `select actor_id as actor, action, target_id as target, reason, before, after from audit_events order by id`,
    );

  it('lists with search, filters and pages, and counts', async () => {
    const support = await signedIn('support_1', ['support']);
    const [ann, bob] = [await auth.addUser('ann'), await auth.addUser('bob')];
    await auth.query(`update users set status = 'blocked' where id = ?`, [bob.id]);
    const names = async (query: string) =>
      (await support.send('GET', `/admin/users${query}`)).json().items.map((user: { id: string }) => user.id);

    const first = (await support.send('GET', '/admin/users?limit=2')).json();
    expect(first.items.map(({ id }: { id: string }) => id)).toEqual([bob.id, ann.id]);
    expect(await names(`?limit=2&cursor=${first.nextCursor}`)).toEqual([support.id]);
    expect(await names('?search=ANN')).toEqual([ann.id]);
    expect(await names('?search=t_1')).toEqual([support.id]);
    expect(await names('?search=n_n')).toEqual([]);
    expect(await names(`?search=${bob.id}`)).toEqual([bob.id]);
    expect(await names('?status=blocked')).toEqual([bob.id]);
    expect(await names('?role=support')).toEqual([support.id]);

    expect((await support.send('GET', '/admin/users/stats')).json()).toEqual({
      total: 3,
      blocked: 1,
      createdLast7Days: 3,
      activeLast24Hours: 1,
    });
    expect((await support.send('GET', `/admin/users/${support.id}`)).json()).toMatchObject({
      email: support.email,
      hasPassword: true,
      connections: [],
      activeSessions: 1,
      lastSeenAt: expect.any(String),
    });
    expect(await support.outcome('GET', `/admin/users/${newId()}`)).toEqual([404, 'not_found']);
    expect(await support.outcome('POST', `/admin/users/${ann.id}/block`, { reason })).toEqual([403, 'forbidden']);
  });

  it('blocks with a reason, ends the sessions and leaves a record', async () => {
    const admin = await signedIn('admin', ['admin']);
    const ann = await signedIn('ann');
    const block = (body: object) => admin.send('POST', `/admin/users/${ann.id}/block`, body);
    expect((await block({})).statusCode).toBe(422);
    expect((await block({ reason })).json()).toMatchObject({ status: 'blocked', activeSessions: 0 });
    expect((await block({ reason })).statusCode).toBe(200);
    expect(await ann.isSignedIn()).toBe(false);
    expect(await ann.signIn(ann.email)).toEqual([403, 'account_blocked']);

    await admin.send('POST', `/admin/users/${ann.id}/unblock`, { reason });
    expect(await ann.signIn(ann.email)).toEqual([200]);
    await admin.send('POST', `/admin/users/${ann.id}/sessions/revoke`, { reason });
    expect(await ann.isSignedIn()).toBe(false);

    const common = { actor: admin.id, target: ann.id, reason };
    expect(await events()).toEqual([
      { ...common, action: 'user.blocked', before: { status: 'active' }, after: { status: 'blocked' } },
      { ...common, action: 'user.unblocked', before: { status: 'blocked' }, after: { status: 'active' } },
      { ...common, action: 'user.sessions_revoked', before: { sessions: 1 }, after: { sessions: 0 } },
    ]);
  });

  it('can block an account while its owner opens a link', async () => {
    const admin = await signedIn('admin', ['admin']);
    for (let round = 0; round < 5; round += 1) {
      const ann = await auth.addUser('ann');
      const browser = auth.browser();
      await browser.send('POST', '/auth/password/forgot', { email: ann.email });
      const body = { token: await auth.mailToken(ann.email, 'reset-password'), password: 'reset password' };
      const [blocked, reset] = await Promise.all([
        admin.outcome('POST', `/admin/users/${ann.id}/block`, { reason }),
        browser.outcome('POST', '/auth/password/reset', body),
        browser.outcome('POST', '/auth/password/forgot', { email: ann.email }),
      ]);
      expect(blocked).toEqual([200]);
      expect([[204], [400, 'token_invalid']]).toContainEqual(reset);
    }
  });

  it('lets nobody act on, or make, somebody stronger', async () => {
    const owner = await signedIn('owner', ['owner']);
    const admin = await signedIn('admin', ['admin']);
    const ann = await signedIn('ann');
    const setRoles = (by: typeof admin, id: string, roles: Role[]) =>
      by.outcome('PUT', `/admin/users/${id}/roles`, { roles, reason });

    expect(await admin.outcome('POST', `/admin/users/${owner.id}/block`, { reason })).toEqual([
      403,
      'role_not_allowed',
    ]);
    expect(await setRoles(admin, owner.id, ['user'])).toEqual([403, 'role_not_allowed']);
    expect(await setRoles(admin, ann.id, ['owner'])).toEqual([403, 'role_not_allowed']);
    expect(await setRoles(admin, admin.id, ['owner'])).toEqual([403, 'role_not_allowed']);
    expect(await admin.outcome('POST', `/admin/users/${admin.id}/block`, { reason })).toEqual([403, 'forbidden']);
    expect(await events()).toEqual([]);

    expect(await setRoles(admin, ann.id, ['user', 'support'])).toEqual([200]);
    expect((await ann.send('GET', '/me')).json().permissions).toContain('users:read');
    expect(await events()).toMatchObject([{ before: { roles: ['user'] }, after: { roles: ['user', 'support'] } }]);
  });

  it('always keeps an owner, even when two of them act on each other', async () => {
    const [first, second] = [await signedIn('first', ['owner']), await signedIn('second', ['owner'])];
    const demote = (by: typeof first, id: string) =>
      by.outcome('PUT', `/admin/users/${id}/roles`, { roles: ['user'], reason });
    await Promise.all([demote(first, second.id), demote(second, first.id)]);
    const owners = await auth.query<{ id: string }>(`select id from users where roles = array['owner']`);
    expect(owners).toHaveLength(1);
    const last = owners[0]?.id === first.id ? first : second;
    expect(await demote(last, last.id)).toEqual([409, 'last_owner']);
  });

  it('starts with seeds in development and with a granted role elsewhere', async () => {
    const run = (work: Parameters<ReturnType<typeof auth.database.em>['transactional']>[0]) =>
      auth.database.em().transactional(work);
    await run((em) => seedUsers(em));
    await run((em) => seedUsers(em));
    expect(await auth.query('select email from users order by id')).toEqual([
      { email: 'admin@example.com' },
      { email: 'user@example.com' },
    ]);
    expect(await auth.browser().signIn('admin@example.com', 'password1234')).toEqual([200]);

    await run((em) => grantRole(em, 'User@Example.com', 'owner'));
    await run((em) => grantRole(em, 'user@example.com', 'owner'));
    expect(await events()).toMatchObject([{ actor: null, after: { roles: ['user', 'owner'] } }]);
    await expect(run((em) => grantRole(em, 'nobody@example.com', 'owner'))).rejects.toMatchObject({
      code: 'not_found',
    });
    await auth.query('update users set email_verified_at = null');
    await expect(run((em) => grantRole(em, 'admin@example.com', 'admin'))).rejects.toMatchObject({
      code: 'email_not_verified',
    });
  });
});
