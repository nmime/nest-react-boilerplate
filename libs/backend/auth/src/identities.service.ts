import type { IdentityProvider } from '@app/contracts';
import { conflict, forbidden } from '@app/core';
import { newId, UnitOfWork } from '@app/database';
import type { Locale } from '@app/i18n';
import { type EntityManager, UniqueConstraintViolationException } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { lockUser } from './accounts';
import { type IdentityProfile, User, UserIdentity, UserPassword } from './entities';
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
    const existing = email ? await em.findOne(User, { email }) : null;
    // Both sides must have proved the address: otherwise whoever typed it first would get into the other's account.
    if (existing && !(emailVerified && existing.emailVerifiedAt)) throw forbidden(undefined, 'email_not_verified');
    if (existing && (await em.count(UserIdentity, { userId: existing.id, provider })) > 0) {
      throw conflict(undefined, 'identity_in_use');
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

  private add(em: EntityManager, userId: string, { provider, subject, profile }: ExternalAccount): void {
    em.create(UserIdentity, { id: newId(), userId, provider, subject, profile });
  }
}

const displayNameOf = ({ name, username, email }: IdentityProfile): string =>
  (name?.trim() || username || email?.split('@')[0] || 'User').slice(0, 80).toWellFormed();
