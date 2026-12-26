import { AuditLog } from '@app/audit';
import type { Role } from '@app/contracts';
import { forbidden, isHardened, notFound } from '@app/core';
import { newId } from '@app/database';
import { type EntityManager, LockMode } from '@mikro-orm/postgresql';
import { hashPassword } from './credentials';
import { User, UserPassword } from './entities';

const seeds: { email: string; displayName: string; roles: Role[] }[] = [
  { email: 'admin@example.com', displayName: 'Admin', roles: ['user', 'owner'] },
  { email: 'user@example.com', displayName: 'User', roles: ['user'] },
];

/** Two known accounts for development; existing ones stay as they are. Call it in a transaction. */
export async function seedUsers(em: EntityManager): Promise<void> {
  if (isHardened()) throw new Error('Accounts with a public password are for development only');
  for (const seed of seeds) {
    if ((await em.count(User, { email: seed.email })) > 0) continue;
    const user = em.create(User, { id: newId(), locale: 'en', emailVerifiedAt: new Date(), ...seed });
    await em.flush();
    em.create(UserPassword, { userId: user.id, hash: await hashPassword('password1234') });
    await em.flush();
  }
}

/** Gives a role to a registered and confirmed account: the way to the first owner. Call it in a transaction. */
export async function grantRole(em: EntityManager, email: string, role: Role): Promise<void> {
  const user = await em.findOne(User, { email: email.trim().toLowerCase() }, { lockMode: LockMode.PESSIMISTIC_WRITE });
  if (!user) throw notFound(`No account with the address ${email}`);
  // Anybody can register an address; only its owner can confirm it.
  if (!user.emailVerifiedAt) throw forbidden('The address is not confirmed yet', 'email_not_verified');
  if (user.roles.includes(role)) return;
  const before = user.roles;
  user.roles = [...before, role];
  await em.flush();
  await new AuditLog().record(em, {
    actorId: null,
    action: 'user.roles_changed',
    targetType: 'user',
    targetId: user.id,
    reason: 'Granted on the command line',
    before: { roles: before },
    after: { roles: user.roles },
  });
}
