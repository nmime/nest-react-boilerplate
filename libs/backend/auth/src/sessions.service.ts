import { permissionsOf, type Role } from '@app/contracts';
import { notFound, type Principal, PrincipalResolver } from '@app/core';
import { newId, sql } from '@app/database';
import type { Locale } from '@app/i18n';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AuthCookies } from './cookies';
import { hashToken, newToken } from './credentials';
import { Session } from './entities';

const lifetimeDays = 30;
const maxUserAgentLength = 256;

/** Who is signing in, from the request. */
export interface Client {
  ip: string;
  userAgent?: string;
  /** Token of the session this browser had until now. */
  previousToken?: string;
}

export interface SignedIn {
  userId: string;
  /** For the cookie; it exists nowhere else. */
  token: string;
}

@Injectable()
export class SessionsService {
  constructor(private readonly em: EntityManager) {}

  /** Every sign-in starts a new session and ends the one the browser had, so a planted token gains nothing. */
  async start(
    em: EntityManager,
    user: { id: string; credentialRevision: number },
    { ip, userAgent, previousToken }: Client,
  ): Promise<SignedIn> {
    const token = newToken();
    await em.insert(Session, {
      id: newId(),
      userId: user.id,
      tokenHash: hashToken(token),
      credentialRevision: user.credentialRevision,
      ip,
      userAgent: userAgent?.slice(0, maxUserAgentLength),
      expiresAt: new Date(Date.now() + lifetimeDays * 86_400_000),
    });
    // After the insert, which locks the account: the account first, then its rows, see `lockUser`.
    if (previousToken) await em.nativeDelete(Session, { tokenHash: hashToken(previousToken) });
    return { userId: user.id, token };
  }

  /** One query answers everything a request needs. The session slides, but is written at most every 5 minutes. */
  async resolve(token: string): Promise<Principal | null> {
    const [row] = await sql<{ userId: string; sessionId: string; roles: Role[]; locale: Locale; stale: boolean }>(
      this.em,
      `select u.id as "userId", s.id as "sessionId", u.roles, u.locale,
              s.last_seen_at < now() - interval '5 minutes' as stale
       from sessions s join users u on u.id = s.user_id
       where s.token_hash = ? and s.expires_at > now()
         and s.credential_revision = u.credential_revision and u.status = 'active'`,
      [hashToken(token)],
    );
    if (!row) return null;
    const { stale, ...principal } = row;
    if (stale) await this.touch(principal.sessionId);
    return { ...principal, permissions: permissionsOf(principal.roles) };
  }

  async list({ userId, sessionId }: Principal) {
    const sessions = await this.em.find(
      Session,
      { userId, expiresAt: { $gt: new Date() } },
      { orderBy: { lastSeenAt: 'desc' } },
    );
    return sessions.map(({ id, ip = null, userAgent = null, createdAt, lastSeenAt, expiresAt }) => ({
      id,
      current: id === sessionId,
      ip,
      userAgent,
      createdAt,
      lastSeenAt,
      expiresAt,
    }));
  }

  async revoke(userId: string, id: string): Promise<void> {
    if ((await this.em.nativeDelete(Session, { id, userId })) === 0) throw notFound();
  }

  /** Returns how many ended. */
  revokeAll(em: EntityManager, userId: string, keep?: string): Promise<number> {
    return em.nativeDelete(Session, { userId, ...(keep ? { id: { $ne: keep } } : {}) });
  }

  async end(token: string): Promise<void> {
    await this.em.nativeDelete(Session, { tokenHash: hashToken(token) });
  }

  private async touch(id: string): Promise<void> {
    await sql(
      this.em,
      `update sessions set last_seen_at = now(), expires_at = now() + ? * interval '1 day'
       where id = ? and last_seen_at < now() - interval '5 minutes'`,
      [lifetimeDays, id],
    );
  }
}

@Injectable()
export class SessionPrincipalResolver extends PrincipalResolver {
  constructor(
    private readonly cookies: AuthCookies,
    private readonly sessions: SessionsService,
  ) {
    super();
  }

  async resolve(request: FastifyRequest): Promise<Principal | null> {
    const token = this.cookies.sessionToken(request);
    return token ? this.sessions.resolve(token) : null;
  }
}
