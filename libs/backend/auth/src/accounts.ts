import { type Me, permissionsOf, type Role, type UserStatus } from '@app/contracts';
import { notFound } from '@app/core';
import { sql } from '@app/database';
import type { Locale } from '@app/i18n';
import { type EntityManager, LockMode } from '@mikro-orm/postgresql';
import { User, UserIdentity } from './entities';

interface AccountRow {
  id: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string;
  status: UserStatus;
  locale: Locale;
  roles: Role[];
  createdAt: string;
  hasPassword: boolean;
  lastSeenAt: string | null;
  activeSessions: number;
}

const toAccount = ({ createdAt, lastSeenAt, ...row }: AccountRow) => ({
  ...row,
  createdAt: new Date(createdAt),
  lastSeenAt: lastSeenAt === null ? null : new Date(lastSeenAt),
});
export type Account = ReturnType<typeof toAccount>;

/** Accounts the way the API shows them; `condition` is SQL about `u`, never input. */
export async function findAccounts(
  em: EntityManager,
  condition: string,
  params: readonly unknown[],
): Promise<Account[]> {
  const rows = await sql<AccountRow>(
    em,
    `select u.id, u.email, u.email_verified_at is not null as "emailVerified", u.display_name as "displayName",
            u.status, u.locale, u.roles, u.created_at as "createdAt",
            exists (select from user_passwords p where p.user_id = u.id) as "hasPassword",
            s.last_seen_at as "lastSeenAt", s.active as "activeSessions"
     from users u cross join lateral (
       select max(last_seen_at) as last_seen_at, count(*) filter (where expires_at > now())::int as active
       from sessions where user_id = u.id
     ) s
     where ${condition}`,
    params,
  );
  return rows.map(toAccount);
}

export async function getAccount(em: EntityManager, id: string): Promise<Account> {
  const [account] = await findAccounts(em, 'u.id = ?', [id]);
  if (!account) throw notFound();
  return account;
}

export async function getMe(em: EntityManager, id: string): Promise<Omit<Me, 'createdAt'> & { createdAt: Date }> {
  const account = await getAccount(em, id);
  return { ...account, permissions: [...permissionsOf(account.roles)] };
}

export async function getConnections(em: EntityManager, userId: string) {
  const identities = await em.find(UserIdentity, { userId }, { orderBy: { id: 'asc' } });
  return identities.map(({ provider, profile, createdAt }) => ({
    provider,
    label: profile.username ? `@${profile.username}` : (profile.email ?? profile.name ?? null),
    createdAt,
  }));
}

/**
 * Changes to one account's ways to sign in, status or roles wait for each other. Lock the account before any row that
 * belongs to it: with one order everywhere two changes cannot wait for each other forever.
 */
export async function lockUser(em: EntityManager, id: string): Promise<User> {
  const user = await em.findOne(User, id, { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true });
  if (!user) throw notFound();
  return user;
}
