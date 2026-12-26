import type { authApi, InputOf } from '@app/contracts';
import { newId, sql, UnitOfWork } from '@app/database';
import type { Locale } from '@app/i18n';
import { NotificationSender } from '@app/notifications';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Inject, Injectable } from '@nestjs/common';
import { lockUser } from './accounts';
import { authConfig, type AuthConfig } from './config';
import { hashPassword } from './credentials';
import { User, UserPassword } from './entities';
import { OneTimeTokens } from './one-time-tokens';
import { AuthThrottles, inEvenTime } from './throttles';

type Registration = InputOf<typeof authApi.register>['body'] & { locale: Locale };

/** Accounts with a password. They can sign in once the address is confirmed. */
@Injectable()
export class RegistrationService {
  constructor(
    @Inject(authConfig.token) private readonly config: AuthConfig,
    private readonly unitOfWork: UnitOfWork,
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

  async verify(token: string): Promise<void> {
    await this.unitOfWork.run(async (em) => {
      const user = await lockUser(em, await this.tokens.consume(em, 'verify-email', token));
      user.emailVerifiedAt ??= new Date();
    });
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
