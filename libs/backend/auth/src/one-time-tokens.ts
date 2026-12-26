import { badRequest } from '@app/core';
import { newId, sql } from '@app/database';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { hashToken, newToken } from './credentials';
import { OneTimeToken, type TokenPurpose } from './entities';

const minute = 60_000;
const lifetimeMs: Record<TokenPurpose, number> = {
  'verify-email': 24 * 60 * minute,
  'reset-password': 60 * minute,
  'link-telegram': 10 * minute,
};

@Injectable()
export class OneTimeTokens {
  /** Only the newest token of a purpose works. */
  async issue(em: EntityManager, userId: string, purpose: TokenPurpose): Promise<{ token: string; expiresAt: Date }> {
    await em.nativeDelete(OneTimeToken, { userId, purpose });
    const token = newToken();
    const expiresAt = new Date(Date.now() + lifetimeMs[purpose]);
    await em.insert(OneTimeToken, { id: newId(), userId, purpose, tokenHash: hashToken(token), expiresAt });
    return { token, expiresAt };
  }

  /**
   * Returns the owner. One statement checks and marks the token, so of two simultaneous uses one fails. Every
   * failure looks the same: unknown, used, expired, for another purpose, or of a blocked account.
   */
  async consume(em: EntityManager, purpose: TokenPurpose, token: string): Promise<string> {
    const [row] = await sql<{ userId: string }>(
      em,
      `update one_time_tokens t set consumed_at = now() from users u
       where t.token_hash = ? and t.purpose = ? and t.consumed_at is null and t.expires_at > now()
         and u.id = t.user_id and u.status = 'active'
       returning t.user_id as "userId"`,
      [hashToken(token), purpose],
    );
    if (!row) throw badRequest(undefined, 'token_invalid');
    return row.userId;
  }

  /** After a change of credentials or a block, no link that is still on its way may work. */
  async revokeAll(em: EntityManager, userId: string): Promise<void> {
    await em.nativeDelete(OneTimeToken, { userId });
  }
}
