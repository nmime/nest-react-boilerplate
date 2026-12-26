import type { authApi, InputOf, meApi } from '@app/contracts';
import { badRequest, forbidden, type Principal, unauthorized } from '@app/core';
import { sql, UnitOfWork } from '@app/database';
import { NotificationSender } from '@app/notifications';
import { EntityManager } from '@mikro-orm/postgresql';
import { Inject, Injectable } from '@nestjs/common';
import { lockUser } from './accounts';
import { authConfig, type AuthConfig } from './config';
import { hashPassword, verifyPassword } from './credentials';
import { Session, User, UserPassword } from './entities';
import { OneTimeTokens } from './one-time-tokens';
import { type Client, SessionsService, type SignedIn } from './sessions.service';
import { AuthThrottles, inEvenTime } from './throttles';

@Injectable()
export class PasswordService {
  constructor(
    @Inject(authConfig.token) private readonly config: AuthConfig,
    private readonly em: EntityManager,
    private readonly unitOfWork: UnitOfWork,
    private readonly sessions: SessionsService,
    private readonly tokens: OneTimeTokens,
    private readonly notifications: NotificationSender,
    private readonly throttles: AuthThrottles,
  ) {}

  /** What is wrong with the account is told only to somebody who knows its password. */
  async login({ email, password }: InputOf<typeof authApi.login>['body'], client: Client): Promise<SignedIn> {
    await this.throttles.login(email, client.ip);
    const user = await this.em.findOne(User, { email });
    const stored = user && (await this.em.findOne(UserPassword, { userId: user.id }));
    const matches = await verifyPassword(password, stored?.hash);
    if (!user || !matches) throw unauthorized(undefined, 'invalid_credentials');
    if (user.status !== 'active') throw forbidden(undefined, 'account_blocked');
    if (!user.emailVerifiedAt) throw forbidden(undefined, 'email_not_verified');
    await this.throttles.loginSucceeded(email, client.ip);
    // The revision was read before the check: a password changed meanwhile makes this session invalid at once.
    return this.sessions.start(this.em, user, client);
  }

  async forgot(email: string, ip: string): Promise<void> {
    await this.throttles.mail(email, ip);
    await inEvenTime(() =>
      this.unitOfWork.run(async (em) => {
        const user = await em.findOne(User, { email, status: 'active' });
        if (!user) return;
        const { token } = await this.tokens.issue(em, user.id, 'reset-password');
        const url = `${this.config.PUBLIC_URL}/reset-password?token=${token}`;
        await this.notifications.email(
          em,
          email,
          'reset-password',
          { displayName: user.displayName, url },
          user.locale,
        );
      }),
    );
  }

  /** The link came by e-mail, so using it also confirms the address. */
  async reset({ token, password }: InputOf<typeof authApi.resetPassword>['body']): Promise<void> {
    await this.unitOfWork.run(async (em) => {
      const user = await lockUser(em, await this.tokens.consume(em, 'reset-password', token));
      user.emailVerifiedAt ??= new Date();
      await this.replace(em, user, password);
      await this.sessions.revokeAll(em, user.id);
    });
  }

  async change(
    { userId, sessionId }: Principal,
    { currentPassword, newPassword }: InputOf<typeof meApi.changePassword>['body'],
  ): Promise<void> {
    await this.throttles.passwordChange(userId);
    await this.unitOfWork.run(async (em) => {
      const user = await lockUser(em, userId);
      if (!user.email) throw badRequest('This account has no e-mail address to sign in with');
      const stored = await em.findOne(UserPassword, { userId });
      if (stored && !(await verifyPassword(currentPassword ?? '', stored.hash))) {
        throw unauthorized(undefined, 'invalid_credentials');
      }
      await this.replace(em, user, newPassword);
      await this.sessions.revokeAll(em, userId, sessionId);
      await em.nativeUpdate(Session, { id: sessionId }, { credentialRevision: user.credentialRevision });
    });
  }

  private async replace(em: EntityManager, user: User, password: string): Promise<void> {
    await sql(
      em,
      `insert into user_passwords (user_id, hash) values (?, ?)
       on conflict (user_id) do update set hash = excluded.hash, updated_at = now()`,
      [user.id, await hashPassword(password)],
    );
    user.credentialRevision += 1;
    await this.tokens.revokeAll(em, user.id);
    if (user.email) {
      await this.notifications.email(
        em,
        user.email,
        'password-changed',
        { displayName: user.displayName },
        user.locale,
      );
    }
  }
}
