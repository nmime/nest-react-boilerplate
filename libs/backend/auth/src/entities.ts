import type { IdentityProvider, Role, UserStatus } from '@app/contracts';
import { timestamps } from '@app/database';
import type { Locale } from '@app/i18n';
import { defineEntity, type InferEntity, p } from '@mikro-orm/postgresql';

export const User = defineEntity({
  name: 'User',
  tableName: 'users',
  properties: {
    id: p.uuid().primary(),
    /** Lower case. Null for an account that came from a provider without a confirmed address. */
    email: p.text().nullable().unique(),
    emailVerifiedAt: p.datetime().nullable(),
    displayName: p.text(),
    locale: p.text().$type<Locale>(),
    status: p.text().$type<UserStatus>().default('active'),
    roles: p.array().columnType('text[]').$type<Role[]>(),
    /** Sessions remember it; raising it signs out every session at once. */
    credentialRevision: p.integer().default(0),
    ...timestamps,
  },
  indexes: [{ properties: ['status', 'id'] }, { properties: ['roles'], type: 'gin' }],
  checks: [{ name: 'ck__users__email_lower', expression: 'email = lower(email)' }],
});
export type User = InferEntity<typeof User>;

const ownerId = () => p.manyToOne(User).mapToPk().joinColumn('user_id').deleteRule('cascade');

export const UserPassword = defineEntity({
  name: 'UserPassword',
  tableName: 'user_passwords',
  // Without an explicit rule the ORM cascades updates of a key that is also a reference.
  properties: { userId: ownerId().updateRule('no action').primary(), hash: p.text(), ...timestamps },
});

/** What a provider said about the person; shown as the label of the connection. */
export interface IdentityProfile {
  name?: string;
  username?: string;
  email?: string;
}

export const UserIdentity = defineEntity({
  name: 'UserIdentity',
  tableName: 'user_identities',
  properties: {
    id: p.uuid().primary(),
    userId: ownerId(),
    provider: p.text().$type<IdentityProvider>(),
    /** The provider's permanent id of the account. */
    subject: p.text(),
    profile: p.json().$type<IdentityProfile>(),
    ...timestamps,
  },
  uniques: [{ properties: ['provider', 'subject'] }, { properties: ['userId', 'provider'] }],
});

export const Session = defineEntity({
  name: 'Session',
  tableName: 'sessions',
  properties: {
    id: p.uuid().primary(),
    userId: ownerId().index(),
    tokenHash: p.text().unique(),
    credentialRevision: p.integer(),
    ip: p.text().nullable(),
    userAgent: p.text().nullable(),
    createdAt: p.datetime().defaultRaw('now()'),
    lastSeenAt: p.datetime().defaultRaw('now()'),
    expiresAt: p.datetime().index(),
  },
});

export type TokenPurpose = 'verify-email' | 'reset-password' | 'link-telegram';

export const OneTimeToken = defineEntity({
  name: 'OneTimeToken',
  tableName: 'one_time_tokens',
  properties: {
    id: p.uuid().primary(),
    userId: ownerId(),
    purpose: p.text().$type<TokenPurpose>(),
    tokenHash: p.text().unique(),
    /** Free for purposes that must carry data, such as a new address. */
    payload: p.json().$type<Record<string, unknown>>().nullable(),
    createdAt: p.datetime().defaultRaw('now()'),
    expiresAt: p.datetime().index(),
    consumedAt: p.datetime().nullable(),
  },
  indexes: [{ properties: ['userId', 'purpose'] }],
});

export const authEntities = [User, UserPassword, UserIdentity, Session, OneTimeToken];
