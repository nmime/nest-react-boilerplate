import { CoreModule } from '@app/core';
import { DatabaseModule } from '@app/database';
import { TelegramBotModule } from '@app/telegram';
import { Module } from '@nestjs/common';
import { entities } from '../features';

@Module({ imports: [CoreModule.forRoot({ name: 'bot' }), DatabaseModule.forRoot({ entities }), TelegramBotModule] })
export class BotModule {}
