import { badRequest } from '@app/core';
import { newId } from '@app/database';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { lockUser } from './accounts';
import { hashToken, newToken } from './credentials';
import { OneTimeToken, type TokenPurpose, User } from './entities';

const minute = 60_000;
const lifetimeMs: Record<TokenPurpose, number> = {
  'verify-email': 24 * 60 * minute,
  'reset-password': 60 * minute,
  'link-telegram': 10 * minute,
};

const invalid = () => badRequest(undefined, 'token_invalid');

@Injectable()
export class OneTimeTokens {
  /** Only the newest token of a purpose works. */
  async issue(em: EntityManager, userId: string, purpose: TokenPurpose): Promise<{ token: string; expiresAt: Date }> {
    await lockUser(em, userId);
    await em.nativeDelete(OneTimeToken, { userId, purpose });
    const token = newToken();
    const expiresAt = new Date(Date.now() + lifetimeMs[purpose]);
    await em.insert(OneTimeToken, { id: newId(), userId, purpose, tokenHash: hashToken(token), expiresAt });
    return { token, expiresAt };
  }

  /**
   * The owner of a token that would work now; the token stays usable. Every failure looks the same: unknown, used,
   * expired, for another purpose, or of a blocked account.
   */
  async ownerOf(em: EntityManager, purpose: TokenPurpose, token: string): Promise<User> {
    const usable = { tokenHash: hashToken(token), purpose, consumedAt: null, expiresAt: { $gt: new Date() } };
    const row = await em.findOne(OneTimeToken, usable);
    const user = row && (await em.findOne(User, { id: row.userId, status: 'active' }));
    if (!user) throw invalid();
    return user;
  }

  /** Uses the token up and returns its owner, locked. Of two simultaneous uses one fails. */
  async consume(em: EntityManager, purpose: TokenPurpose, token: string): Promise<User> {
    const user = await lockUser(em, (await this.ownerOf(em, purpose, token)).id);
    // While this waited for the lock the token may have been used or, with a new password or a block, deleted.
    const unused = { tokenHash: hashToken(token), consumedAt: null };
    if ((await em.nativeUpdate(OneTimeToken, unused, { consumedAt: new Date() })) === 0) throw invalid();
    return user;
  }

  /** After a change of credentials or a block, no link that is still on its way may work. */
  async revokeAll(em: EntityManager, userId: string): Promise<void> {
    await em.nativeDelete(OneTimeToken, { userId });
  }
}
