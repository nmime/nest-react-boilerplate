import { PermanentFailure } from '@app/jobs';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { type NotificationsConfig, notificationsConfig } from './config';

interface Email {
  /** Becomes the Message-ID, so a repeated delivery can be recognised. */
  id: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

@Injectable()
export class EmailTransport implements OnApplicationShutdown {
  private readonly smtp;
  private readonly from: string;
  private readonly domain: string;

  constructor(@Inject(notificationsConfig.token) config: NotificationsConfig) {
    this.from = config.MAIL_FROM;
    this.domain = /@([^\s>]+)/.exec(config.MAIL_FROM)?.[1] ?? 'localhost';
    this.smtp = createTransport({
      url: config.SMTP_URL,
      pool: true,
      // The slots of the worker are the limit. With fewer connections a password e-mail would wait here for bulk ones.
      maxConnections: 100,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }

  async send({ id, to, ...content }: Email): Promise<void> {
    try {
      await this.smtp.sendMail({
        ...content,
        from: this.from,
        // An object is taken as it is, a string would be parsed as a list.
        to: { name: '', address: to },
        messageId: `<${id}@${this.domain}>`,
        headers: { 'Auto-Submitted': 'auto-generated' },
      });
    } catch (error) {
      throw emailFailure(error);
    }
  }

  onApplicationShutdown(): void {
    this.smtp.close();
  }
}

/**
 * A refused address or message is final. A refused login or sender (also 5xx) is a mistake in the settings: worth a
 * retry.
 * Servers quote addresses and links in their answers, so only the codes go into the message.
 */
export function emailFailure(error: unknown): Error {
  const { code, command, response, responseCode } = Object(error) as Record<string, unknown>;
  const detail = /^\d{3}(?:[ -]\d\.\d{1,3}\.\d{1,3})?/.exec(String(response ?? ''))?.[0];
  const message = ['SMTP', command, code, detail].filter(Boolean).join(' ');
  const aboutThisMessage = (code === 'EENVELOPE' && command !== 'MAIL FROM') || code === 'EMESSAGE';
  const temporary = typeof responseCode === 'number' && responseCode < 500;
  return aboutThisMessage && !temporary ? new PermanentFailure(message) : new Error(message);
}
