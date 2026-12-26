import { JobsModule } from '@app/jobs';
import { Module } from '@nestjs/common';
import { notificationsConfig } from './config';
import { EmailTransport } from './email-transport';
import { SendEmailHandler, SendTelegramHandler } from './handlers';
import { MessageDelivery } from './message-delivery';
import { NotificationSender } from './notification-sender';
import { TelegramApi } from './telegram-api';

/** Import it wherever messages are sent. */
@Module({ imports: [JobsModule], providers: [NotificationSender], exports: [NotificationSender] })
export class NotificationsModule {}

/** Only for the worker: talks to SMTP and Telegram. */
@Module({
  providers: [
    notificationsConfig.provider,
    EmailTransport,
    TelegramApi,
    MessageDelivery,
    SendEmailHandler,
    SendTelegramHandler,
  ],
  exports: [MessageDelivery],
})
export class NotificationsWorkerModule {}
