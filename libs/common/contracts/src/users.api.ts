import { z } from 'zod';
import { endpoint } from './endpoint';
import { idSchema, isoDate, localeSchema, reasonSchema, searchSchema } from './fields';
import { connectionSchema } from './me.api';
import { page, pageQuery } from './pagination';
import { roleSchema } from './permissions';

export const userStatuses = ['active', 'blocked'] as const;
export const userStatusSchema = z.enum(userStatuses);
export type UserStatus = z.output<typeof userStatusSchema>;

export const userSummarySchema = z.object({
  id: idSchema,
  email: z.string().nullable(),
  emailVerified: z.boolean(),
  displayName: z.string(),
  status: userStatusSchema,
  roles: z.array(roleSchema),
  createdAt: isoDate,
  /** Last activity in a session that still exists. */
  lastSeenAt: isoDate.nullable(),
});
export type UserSummary = z.output<typeof userSummarySchema>;

export const userDetailSchema = userSummarySchema.extend({
  locale: localeSchema,
  hasPassword: z.boolean(),
  connections: z.array(connectionSchema),
  activeSessions: z.number().int(),
});
export type UserDetail = z.output<typeof userDetailSchema>;

const userParams = z.object({ id: idSchema });

export const usersApi = {
  list: endpoint({
    method: 'GET',
    path: '/api/admin/users',
    access: 'users:read',
    summary: 'Accounts, newest first; search matches the e-mail, the name or the exact id',
    query: pageQuery.extend({
      search: searchSchema.optional(),
      status: userStatusSchema.optional(),
      role: roleSchema.optional(),
    }),
    response: page(userSummarySchema),
  }),
  stats: endpoint({
    method: 'GET',
    path: '/api/admin/users/stats',
    access: 'users:read',
    summary: 'Account totals for the dashboard',
    response: z.object({
      total: z.number().int(),
      blocked: z.number().int(),
      createdLast7Days: z.number().int(),
      activeLast24Hours: z.number().int(),
    }),
  }),
  get: endpoint({
    method: 'GET',
    path: '/api/admin/users/:id',
    access: 'users:read',
    summary: 'One account',
    params: userParams,
    response: userDetailSchema,
  }),
  block: endpoint({
    method: 'POST',
    path: '/api/admin/users/:id/block',
    access: 'users:write',
    summary: 'Block an account and end its sessions',
    params: userParams,
    body: z.object({ reason: reasonSchema }),
    response: userDetailSchema,
  }),
  unblock: endpoint({
    method: 'POST',
    path: '/api/admin/users/:id/unblock',
    access: 'users:write',
    summary: 'Let a blocked account sign in again',
    params: userParams,
    body: z.object({ reason: reasonSchema }),
    response: userDetailSchema,
  }),
  setRoles: endpoint({
    method: 'PUT',
    path: '/api/admin/users/:id/roles',
    access: 'users:roles',
    summary: 'Replace the roles; the last owner stays, and nobody grants more than they hold',
    params: userParams,
    body: z.object({
      roles: z
        .array(roleSchema)
        .min(1)
        .transform((roles) => [...new Set(roles)]),
      reason: reasonSchema,
    }),
    response: userDetailSchema,
  }),
  revokeSessions: endpoint({
    method: 'POST',
    path: '/api/admin/users/:id/sessions/revoke',
    access: 'users:write',
    summary: 'Sign out every session of an account',
    params: userParams,
    body: z.object({ reason: reasonSchema }),
    response: userDetailSchema,
  }),
};
