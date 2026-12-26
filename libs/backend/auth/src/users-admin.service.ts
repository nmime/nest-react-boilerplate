import { type AuditEntry, AuditLog } from '@app/audit';
import { coversRoles, idSchema, type InputOf, type Role, type usersApi } from '@app/contracts';
import { conflict, forbidden, type Principal } from '@app/core';
import { idFromCursor, pageById, sql, UnitOfWork } from '@app/database';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { findAccounts, getAccount, getConnections, lockUser } from './accounts';
import type { User } from './entities';
import { OneTimeTokens } from './one-time-tokens';
import { SessionsService } from './sessions.service';

interface Action {
  actor: Principal;
  userId: string;
  reason: string;
}
type Change = Pick<AuditEntry, 'action' | 'before' | 'after'>;

@Injectable()
export class UsersAdminService {
  constructor(
    private readonly em: EntityManager,
    private readonly unitOfWork: UnitOfWork,
    private readonly sessions: SessionsService,
    private readonly tokens: OneTimeTokens,
    private readonly audit: AuditLog,
  ) {}

  async list({ cursor, limit, search, status, role }: InputOf<typeof usersApi.list>['query']) {
    const conditions: [string, ...unknown[]][] = [['true']];
    const before = idFromCursor(cursor);
    if (before) conditions.push(['u.id < ?', before]);
    if (status) conditions.push(['u.status = ?', status]);
    if (role) conditions.push(['u.roles @> array[?]::text[]', [role]]);
    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
      if (idSchema.safeParse(search).success) conditions.push(['u.id = ?', search]);
      else conditions.push(['(u.email ilike ? or u.display_name ilike ?)', pattern, pattern]);
    }
    const accounts = await findAccounts(
      this.em,
      `${conditions.map(([condition]) => condition).join(' and ')} order by u.id desc limit ?`,
      [...conditions.flatMap(([, ...params]) => params), limit + 1],
    );
    return pageById(accounts, limit, (account) => account);
  }

  async stats() {
    const [row] = await sql<{ total: number; blocked: number; createdLast7Days: number; activeLast24Hours: number }>(
      this.em,
      `select count(*)::int as total,
              count(*) filter (where status = 'blocked')::int as blocked,
              count(*) filter (where created_at > now() - interval '7 days')::int as "createdLast7Days",
              (select count(distinct user_id)::int from sessions
               where last_seen_at > now() - interval '24 hours') as "activeLast24Hours"
       from users`,
    );
    return row ?? { total: 0, blocked: 0, createdLast7Days: 0, activeLast24Hours: 0 };
  }

  async get(id: string) {
    return { ...(await getAccount(this.em, id)), connections: await getConnections(this.em, id) };
  }

  async block(action: Action) {
    if (action.userId === action.actor.userId) throw forbidden('You cannot block your own account');
    return this.change(action, async (em, user) => {
      if (user.status === 'blocked') return undefined;
      user.status = 'blocked';
      await this.sessions.revokeAll(em, user.id);
      await this.tokens.revokeAll(em, user.id);
      return { action: 'user.blocked', before: { status: 'active' }, after: { status: 'blocked' } };
    });
  }

  async unblock(action: Action) {
    return this.change(action, async (_em, user) => {
      if (user.status === 'active') return undefined;
      user.status = 'active';
      return { action: 'user.unblocked', before: { status: 'blocked' }, after: { status: 'active' } };
    });
  }

  async setRoles({ roles, ...action }: Action & { roles: Role[] }) {
    if (!coversRoles(action.actor.permissions, roles)) throw forbidden(undefined, 'role_not_allowed');
    return this.change(action, async (_em, user) => {
      const before = user.roles;
      if (before.length === roles.length && roles.every((role) => before.includes(role))) return undefined;
      user.roles = roles;
      return { action: 'user.roles_changed', before: { roles: before }, after: { roles } };
    });
  }

  async revokeSessions(action: Action) {
    return this.change(action, async (em, user) => {
      const count = await this.sessions.revokeAll(em, user.id);
      return { action: 'user.sessions_revoked', before: { sessions: count }, after: { sessions: 0 } };
    });
  }

  /** The guards, the change and its audit event in one transaction. An unchanged account leaves no event. */
  private async change(
    { actor, userId, reason }: Action,
    apply: (em: EntityManager, user: User) => Promise<Change | undefined>,
  ) {
    await this.unitOfWork.run(async (em) => {
      // Locked first and in one order: two owners who act on each other at the same moment take turns.
      const owners = await sql<{ id: string }>(
        em,
        `select id from users where roles @> array['owner'] and status = 'active' order by id for update`,
      );
      const user = await lockUser(em, userId);
      if (!coversRoles(actor.permissions, user.roles)) throw forbidden(undefined, 'role_not_allowed');
      const change = await apply(em, user);
      if (!change) return;
      const isOwner = user.status === 'active' && user.roles.includes('owner');
      if (!isOwner && owners.length === 1 && owners[0]?.id === userId) throw conflict(undefined, 'last_owner');
      await this.audit.record(em, { actorId: actor.userId, targetType: 'user', targetId: userId, reason, ...change });
    });
    return this.get(userId);
  }
}
