import type { authApi, InputOf } from '@app/contracts';
import { unauthorized } from '@app/core';
import { newId, sql, UnitOfWork } from '@app/database';
import type { Locale } from '@app/i18n';
import { NotificationSender } from '@app/notifications';
import { EntityManager } from '@mikro-orm/postgresql';
import { Inject, Injectable } from '@nestjs/common';
import { authConfig, type AuthConfig } from './config';
import { hashPassword, verifyPassword } from './credentials';
import { User, UserPassword } from './entities';
import { OneTimeTokens } from './one-time-tokens';
import { type Client, SessionsService, type SignedIn } from './sessions.service';
import { AuthThrottles, inEvenTime } from './throttles';

type Registration = InputOf<typeof authApi.register>['body'] & { locale: Locale };

/** Accounts with a password. They can sign in once the address is confirmed. */
@Injectable()
export class RegistrationService {
  constructor(
    @Inject(authConfig.token) private readonly config: AuthConfig,
    private readonly em: EntityManager,
    private readonly unitOfWork: UnitOfWork,
    private readonly sessions: SessionsService,
    private readonly tokens: OneTimeTokens,
    private readonly notifications: NotificationSender,
    private readonly throttles: AuthThrottles,
  ) {}

  /**
   * A known address gets an e-mail that says so, and the account stays as it is, even when it was never confirmed:
   * otherwise a second registration could swap the password behind the link the owner is about to open.
   */
  async register({ email, password, displayName, locale }: Registration, ip: string): Promise<void> {
    await this.throttles.mail(email, ip);
    await inEvenTime(async () => {
      const hash = await hashPassword(password);
      await this.unitOfWork.run(async (em) => {
        const id = newId();
        const created = await sql(
          em,
          `insert into users (id, email, display_name, locale, roles) values (?, ?, ?, ?, array['user'])
           on conflict (email) do nothing returning id`,
          [id, email, displayName, locale],
        );
        if (created.length > 0) {
          await em.insert(UserPassword, { userId: id, hash });
          await this.sendVerification(em, { id, email, displayName, locale });
          return;
        }
        const existing = await em.findOneOrFail(User, { email });
        if (existing.status !== 'active') return;
        const data = { displayName: existing.displayName, url: `${this.config.PUBLIC_URL}/sign-in` };
        await this.notifications.email(em, email, 'account-exists', data, existing.locale);
      });
    });
  }

  async resend(email: string, ip: string): Promise<void> {
    await this.throttles.mail(email, ip);
    await inEvenTime(() =>
      this.unitOfWork.run(async (em) => {
        const user = await em.findOne(User, { email, status: 'active', emailVerifiedAt: null });
        if (user) await this.sendVerification(em, { ...user, email });
      }),
    );
  }

  /**
   * Confirms the address and signs in. The link proves the address, the password proves that the account belongs to the
   * same person: anybody could have registered the address before its owner. A wrong password leaves the link usable.
   */
  async confirm({ token, password }: InputOf<typeof authApi.verifyEmail>['body'], client: Client): Promise<SignedIn> {
    const { id: userId, email } = await this.tokens.ownerOf(this.em, 'verify-email', token);
    await this.throttles.login(email ?? userId, client.ip);
    const stored = await this.em.findOne(UserPassword, { userId });
    if (!(await verifyPassword(password, stored?.hash))) throw unauthorized(undefined, 'invalid_credentials');
    const signedIn = await this.unitOfWork.run(async (em) => {
      // A password changed since the check has deleted the token.
      const user = await this.tokens.consume(em, 'verify-email', token);
      user.emailVerifiedAt ??= new Date();
      return this.sessions.start(em, user, client);
    });
    await this.throttles.loginSucceeded(email ?? userId, client.ip);
    return signedIn;
  }

  private async sendVerification(
    em: EntityManager,
    { id, email, displayName, locale }: Pick<User, 'id' | 'displayName' | 'locale'> & { email: string },
  ): Promise<void> {
    const { token } = await this.tokens.issue(em, id, 'verify-email');
    const url = `${this.config.PUBLIC_URL}/verify-email?token=${token}`;
    await this.notifications.email(em, email, 'verify-email', { displayName, url }, locale);
  }
}
