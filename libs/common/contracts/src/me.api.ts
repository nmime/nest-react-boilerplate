import { z } from 'zod';
import { endpoint } from './endpoint';
import {
  currentPasswordSchema,
  displayNameSchema,
  idSchema,
  isoDate,
  localeSchema,
  newPasswordSchema,
  returnToSchema,
} from './fields';
import { permissions, roleSchema } from './permissions';

/** Accounts at other services that can be linked and used to sign in. */
export const identityProviders = ['google', 'telegram'] as const;
export const identityProviderSchema = z.enum(identityProviders);
export type IdentityProvider = z.output<typeof identityProviderSchema>;

export const meSchema = z.object({
  id: idSchema,
  email: z.string().nullable(),
  emailVerified: z.boolean(),
  displayName: z.string(),
  locale: localeSchema,
  roles: z.array(roleSchema),
  permissions: z.array(z.enum(permissions)),
  /** False for an account that only signs in through a provider. */
  hasPassword: z.boolean(),
  createdAt: isoDate,
});
export type Me = z.output<typeof meSchema>;

export const sessionSchema = z.object({
  id: idSchema,
  current: z.boolean(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: isoDate,
  lastSeenAt: isoDate,
  expiresAt: isoDate,
});
export type Session = z.output<typeof sessionSchema>;

export const connectionSchema = z.object({
  provider: identityProviderSchema,
  /** The name or address the provider reported, for display only. */
  label: z.string().nullable(),
  createdAt: isoDate,
});
export type Connection = z.output<typeof connectionSchema>;

const providerParams = z.object({ provider: identityProviderSchema });

export const meApi = {
  get: endpoint({
    method: 'GET',
    path: '/api/me',
    access: 'user',
    summary: 'The signed-in account with its permissions',
    response: meSchema,
  }),
  update: endpoint({
    method: 'PATCH',
    path: '/api/me',
    access: 'user',
    summary: 'Change the display name or language',
    body: z.object({ displayName: displayNameSchema.optional(), locale: localeSchema.optional() }),
    response: meSchema,
  }),
  changePassword: endpoint({
    method: 'POST',
    path: '/api/me/password',
    access: 'user',
    summary: 'Set a new password and sign out every other session; an account with a password must give it',
    body: z.object({ currentPassword: currentPasswordSchema.optional(), newPassword: newPasswordSchema }),
  }),
  sessions: endpoint({
    method: 'GET',
    path: '/api/me/sessions',
    access: 'user',
    summary: 'Active sessions, the most recently used first',
    response: z.object({ items: z.array(sessionSchema) }),
  }),
  revokeSession: endpoint({
    method: 'DELETE',
    path: '/api/me/sessions/:id',
    access: 'user',
    summary: 'Sign out one session',
    params: z.object({ id: idSchema }),
  }),
  revokeOtherSessions: endpoint({
    method: 'POST',
    path: '/api/me/sessions/revoke-others',
    access: 'user',
    summary: 'Sign out every session except the current one',
  }),
  connections: endpoint({
    method: 'GET',
    path: '/api/me/connections',
    access: 'user',
    summary: 'Linked sign-in providers',
    response: z.object({ items: z.array(connectionSchema) }),
  }),
  startConnection: endpoint({
    method: 'POST',
    path: '/api/me/connections/:provider/start',
    access: 'user',
    summary: 'Begin linking a provider; the browser goes to the returned URL and comes back to returnTo',
    params: providerParams,
    body: z.object({ returnTo: returnToSchema.default('/') }),
    response: z.object({ authorizationUrl: z.url() }),
  }),
  createTelegramLink: endpoint({
    method: 'POST',
    path: '/api/me/connections/telegram/link',
    access: 'user',
    summary: 'A one-time link that opens the bot and links that Telegram account',
    response: z.object({ url: z.url(), expiresAt: isoDate }),
  }),
  removeConnection: endpoint({
    method: 'DELETE',
    path: '/api/me/connections/:provider',
    access: 'user',
    summary: 'Unlink a provider; the last way to sign in cannot be removed',
    params: providerParams,
  }),
};
