import type { IdentityProvider } from '@app/contracts';
import { conflict, forbidden } from '@app/core';
import { newId, UnitOfWork } from '@app/database';
import type { Locale } from '@app/i18n';
import { type EntityManager, LockMode, UniqueConstraintViolationException } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { lockUser } from './accounts';
import { type IdentityProfile, User, UserIdentity, UserPassword } from './entities';
import { OneTimeTokens } from './one-time-tokens';
import { type Client, SessionsService, type SignedIn } from './sessions.service';

/** A person as a provider proved them to be. */
export interface ExternalAccount {
  provider: IdentityProvider;
  subject: string;
  /** Lower case. */
  email?: string;
  /** The provider itself checked that the person owns the address. */
  emailVerified: boolean;
  profile: IdentityProfile;
  locale: Locale;
}

@Injectable()
export class IdentitiesService {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly sessions: SessionsService,
    private readonly tokens: OneTimeTokens,
  ) {}

  /** Signs in the account that has this identity; the first time, links it or creates an account. */
  async signIn(external: ExternalAccount, client: Client): Promise<SignedIn> {
    const attempt = () =>
      this.unitOfWork.run(async (em) => {
        const user = await this.findOrCreate(em, external);
        if (user.status !== 'active') throw forbidden(undefined, 'account_blocked');
        return this.sessions.start(em, user, client);
      });
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof UniqueConstraintViolationException)) throw error;
      // Two first sign-ins at once: the other one won, so now its account is found.
      return attempt();
    }
  }

  /** Links the identity to a signed-in account. */
  async connect(em: EntityManager, userId: string, external: ExternalAccount): Promise<User> {
    const user = await lockUser(em, userId);
    const { provider, subject, profile } = external;
    const identity = await em.findOne(UserIdentity, { provider, subject });
    if (identity?.userId === userId) {
      identity.profile = profile;
      return user;
    }
    // Taken by another account, or this account already has another identity of the provider.
    if (identity ?? (await em.findOne(UserIdentity, { userId, provider })))
      throw conflict(undefined, 'identity_in_use');
    this.add(em, userId, external);
    await em.flush();
    return user;
  }

  async disconnect(userId: string, provider: IdentityProvider): Promise<void> {
    await this.unitOfWork.run(async (em) => {
      const user = await lockUser(em, userId);
      const identities = await em.find(UserIdentity, { userId });
      const removed = identities.find((identity) => identity.provider === provider);
      if (!removed) return;
      const byPassword = Boolean(user.emailVerifiedAt) && (await em.count(UserPassword, { userId })) > 0;
      if (identities.length === 1 && !byPassword) throw conflict(undefined, 'last_sign_in_method');
      em.remove(removed);
    });
  }

  private async findOrCreate(em: EntityManager, external: ExternalAccount): Promise<User> {
    const { provider, subject, email, emailVerified, profile, locale } = external;
    const identity = await em.findOne(UserIdentity, { provider, subject });
    if (identity) {
      identity.profile = profile;
      return em.findOneOrFail(User, identity.userId);
    }
    const existing = email ? await em.findOne(User, { email }, { lockMode: LockMode.PESSIMISTIC_WRITE }) : null;
    if (existing) {
      if (!emailVerified) throw forbidden(undefined, 'email_not_verified');
      const linked = await em.findOne(UserIdentity, { userId: existing.id, provider });
      // Another first sign-in linked it while this one waited for the lock.
      if (linked?.subject === subject) return existing;
      if (linked) throw conflict(undefined, 'identity_in_use');
      if (!existing.emailVerifiedAt) await this.claim(em, existing);
    }
    const user =
      existing ??
      em.create(User, {
        id: newId(),
        email: emailVerified ? email : null,
        emailVerifiedAt: email && emailVerified ? new Date() : null,
        displayName: displayNameOf(profile),
        locale,
        status: 'active',
        roles: ['user'],
        credentialRevision: 0,
      });
    await em.flush();
    this.add(em, user.id, external);
    await em.flush();
    return user;
  }

  /**
   * The provider proved the address, and nobody else ever did: the account goes to this person, without anything that
   * whoever registered the address could still sign in with.
   */
  private async claim(em: EntityManager, user: User): Promise<void> {
    await em.nativeDelete(UserPassword, { userId: user.id });
    await this.tokens.revokeAll(em, user.id);
    await this.sessions.revokeAll(em, user.id);
    user.credentialRevision += 1;
    user.emailVerifiedAt = new Date();
  }

  private add(em: EntityManager, userId: string, { provider, subject, profile }: ExternalAccount): void {
    em.create(UserIdentity, { id: newId(), userId, provider, subject, profile });
  }
}

const displayNameOf = ({ name, username, email }: IdentityProfile): string =>
  (name?.trim() || username || email?.split('@')[0] || 'User').slice(0, 80).toWellFormed();
