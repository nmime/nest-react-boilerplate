import { TelegramAccounts } from '@app/auth';
import { UnitOfWork } from '@app/database';
import type { Locale } from '@app/i18n';
import { Injectable } from '@nestjs/common';
import type { User } from 'grammy/types';

/** What the bot needs from accounts. Updates are not HTTP requests, so each call opens its own transaction. */
@Injectable()
export class BotAccounts {
  constructor(
    private readonly accounts: TelegramAccounts,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /** Null when nobody has signed in with this Telegram account. */
  async localeOf(telegramId: number): Promise<Locale | null> {
    const user = await this.unitOfWork.run((em) => this.accounts.find(em, telegramId));
    return user?.locale ?? null;
  }

  /** False when nobody has signed in with this Telegram account. */
  setLocale(telegramId: number, locale: Locale): Promise<boolean> {
    return this.unitOfWork.run(async (em) => {
      const user = await this.accounts.find(em, telegramId);
      if (user) user.locale = locale;
      return user !== null;
    });
  }

  /** The account that the link would connect, to ask before `link`. */
  preview(linkToken: string) {
    return this.unitOfWork.run((em) => this.accounts.preview(em, linkToken));
  }

  async link(linkToken: string, telegramUser: User): Promise<void> {
    await this.unitOfWork.run((em) => this.accounts.link(em, { linkToken, telegramUser }));
  }
}
