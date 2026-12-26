import { z } from 'zod';

export const permissions = [
  'users:read',
  'users:write',
  'users:roles',
  'audit:read',
  'jobs:read',
  'jobs:write',
  'broadcasts:read',
  'broadcasts:write',
] as const;
export type Permission = (typeof permissions)[number];

export const roles = ['user', 'support', 'admin', 'owner'] as const;
export type Role = (typeof roles)[number];
export const roleSchema = z.enum(roles);

export const rolePermissions: Readonly<Record<Role, readonly Permission[]>> = {
  user: [],
  support: ['users:read', 'audit:read', 'jobs:read', 'broadcasts:read'],
  admin: ['users:read', 'users:write', 'users:roles', 'audit:read', 'jobs:read', 'broadcasts:read', 'broadcasts:write'],
  owner: permissions,
};

export function permissionsOf(granted: readonly Role[]): ReadonlySet<Permission> {
  return new Set(granted.flatMap((role) => rolePermissions[role]));
}

/** Nobody may hand out, or act on somebody with, a role that is stronger than their own permissions. */
export function coversRoles(held: ReadonlySet<Permission>, target: readonly Role[]): boolean {
  return [...permissionsOf(target)].every((permission) => held.has(permission));
}
