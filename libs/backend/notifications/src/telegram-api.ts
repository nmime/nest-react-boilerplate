import { fetchJson, OutboundError } from '@app/core';
import { PermanentFailure, RetryLater } from '@app/jobs';
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { type NotificationsConfig, notificationsConfig } from './config';
import { TelegramPace } from './telegram-pace';

const answerSchema = z.object({ ok: z.literal(true) });
const refusalSchema = z.object({
  description: z.string().optional(),
  parameters: z.object({ retry_after: z.number().optional() }).optional(),
});

/** The Bot API for messages sent by jobs; the bot itself uses grammY. */
@Injectable()
export class TelegramApi {
  private readonly pace = new TelegramPace();

  constructor(@Inject(notificationsConfig.token) private readonly config: NotificationsConfig) {}

  /** Waits for its turn, then calls once. Throws what a job handler should throw. */
  async call(method: string, body: { chat_id: string; [field: string]: unknown }, signal?: AbortSignal): Promise<void> {
    const token = this.config.TELEGRAM_BOT_TOKEN;
    if (!token) throw new PermanentFailure('TELEGRAM_BOT_TOKEN is not set');
    const waitMs = this.pace.reserve(body.chat_id);
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    this.pace.refuseWhilePaused();
    signal?.throwIfAborted();
    try {
      // The token is part of the URL. Errors of `fetchJson` name only the host.
      const url = `https://api.telegram.org/bot${token}/${method}`;
      await fetchJson(url, { method: 'POST', body, schema: answerSchema, signal });
    } catch (error) {
      const failure = telegramFailure(error);
      if (failure instanceof RetryLater) this.pace.pause(failure.delayMs);
      throw failure;
    }
  }
}

/** 400 and 403 are about this chat or this message: unknown chat, blocked bot, bad text. No retry helps. */
export function telegramFailure(error: unknown): unknown {
  if (!(error instanceof OutboundError)) return error;
  const { description = 'no reason given', parameters } = refusalSchema.safeParse(error.body).data ?? {};
  const message = `Telegram answered ${error.status}: ${description}`;
  if (error.status === 429) return new RetryLater((parameters?.retry_after ?? 5) * 1000, message);
  if (error.status === 400 || error.status === 403) return new PermanentFailure(message);
  return error;
}
