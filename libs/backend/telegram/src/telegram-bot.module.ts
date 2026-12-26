import { AccountsModule } from '@app/auth';
import { Redis } from '@app/core';
import { Module } from '@nestjs/common';
import { Bot } from 'grammy';
import { createBot } from './bot';
import { BotAccounts } from './bot-accounts';
import { BotSetup } from './bot-setup';
import { telegramConfig } from './config';
import { Polling } from './polling';
import { UpdateProcessor } from './update-processor';
import { Webhook } from './webhook';

/** The Telegram bot. Needs a process that serves HTTP (`bootstrapHttp`), because the webhook is a route. */
@Module({
  imports: [AccountsModule],
  providers: [
    telegramConfig.provider,
    BotAccounts,
    { provide: Bot, inject: [telegramConfig.token, BotAccounts, Redis], useFactory: createBot },
    UpdateProcessor,
    Webhook,
    Polling,
    BotSetup,
  ],
})
export class TelegramBotModule {}
