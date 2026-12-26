import type { Locale } from '@app/i18n';
import { PermanentFailure } from '@app/jobs';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { EmailTransport } from './email-transport';
import { TelegramApi } from './telegram-api';
import { type EmailTemplate, renderEmail, renderTelegram } from './templates';

/**
 * Renders and sends one message now; for job handlers of the worker. Everybody else leaves an e-mail with
 * `NotificationSender`. It throws `PermanentFailure` when no retry can help and `RetryLater` when the provider asks to
 * wait.
 */
@Injectable()
export class MessageDelivery {
  constructor(
    private readonly emails: EmailTransport,
    private readonly telegramApi: TelegramApi,
  ) {}

  async email(message: { id: string; to: string; template: EmailTemplate; data: unknown; locale: Locale }) {
    const { id, to, template, data, locale } = message;
    await this.emails.send({ id, to, ...rendered(() => renderEmail(template, data, locale)) });
  }

  /** `chatId` of a person is their Telegram user id: the `subject` of the identity. */
  async telegram({ chatId, signal, ...text }: { chatId: string; title: string; body: string; signal: AbortSignal }) {
    await this.telegramApi.call('sendMessage', { chat_id: chatId, ...renderTelegram(text) }, signal);
  }
}

function rendered<T>(render: () => T): T {
  try {
    return render();
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    throw new PermanentFailure(`Missing or wrong data: ${error.issues.map(({ path }) => path.join('.')).join(', ')}`);
  }
}
