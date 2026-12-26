import { createHash, timingSafeEqual } from 'node:crypto';
import { badRequest, unauthorized } from '@app/core';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Update } from 'grammy/types';
import { z } from 'zod';
import { telegramConfig, type TelegramConfig, webhookOf } from './config';
import { UpdateProcessor } from './update-processor';

const bodyLimit = 256 * 1024;
// The fields are Telegram's business: a stricter check would refuse whatever it adds next.
const updateSchema = z.custom<Update>((value) => z.object({ update_id: z.int() }).safeParse(value).success);

/** The mark of `@Internal()`: updates come from a few addresses, so the rate limit must not count them. */
const internal: object = { internal: true };

/** Receives updates when a webhook is configured. Its path is known only at start, hence no controller. */
@Injectable()
export class Webhook implements OnModuleInit {
  constructor(
    @Inject(telegramConfig.token) private readonly config: TelegramConfig,
    private readonly host: HttpAdapterHost,
    private readonly updates: UpdateProcessor,
  ) {}

  onModuleInit(): void {
    const target = webhookOf(this.config);
    if (!target) return;
    const isSecret = secretCheck(target.secret);
    this.host.httpAdapter.getInstance<FastifyInstance>().route({
      method: 'POST',
      url: target.path,
      bodyLimit,
      config: internal,
      // Before the body is read.
      onRequest: async (request: FastifyRequest) => {
        if (!isSecret(request.headers['x-telegram-bot-api-secret-token'])) throw unauthorized();
      },
      handler: async (request: FastifyRequest) => {
        const update = updateSchema.safeParse(request.body);
        if (!update.success) throw badRequest();
        await this.updates.accept(update.data);
        return { ok: true };
      },
    });
  }
}

function secretCheck(secret: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  const expected = digest(secret);
  return (given: unknown) => typeof given === 'string' && timingSafeEqual(digest(given), expected);
}
