import type { Locale } from '@app/i18n';
import { PermanentFailure } from '@app/jobs';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { EmailTransport } from './email-transport';
import { TelegramApi } from './telegram-api';
import { type EmailTemplate, renderEmail, renderTelegram, type TelegramTemplate } from './templates';

/**
 * Renders and sends one message now; for job handlers of the worker. Everybody else uses `NotificationSender`. It
 * throws `PermanentFailure` when no retry can help and `RetryLater` when the provider asks to wait.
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

  async telegram(message: { chatId: string; template: TelegramTemplate; data: unknown; signal: AbortSignal }) {
    const { chatId, template, data, signal } = message;
    const content = rendered(() => renderTelegram(template, data));
    await this.telegramApi.call('sendMessage', { chat_id: chatId, ...content }, signal);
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
