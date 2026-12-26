import { bootstrapHttp } from '@app/core';
import { BotModule } from './bot.module';

// Not `bootstrapWorker`: Telegram calls the webhook of this process.
await bootstrapHttp(BotModule, { name: 'bot', port: 3002 });
