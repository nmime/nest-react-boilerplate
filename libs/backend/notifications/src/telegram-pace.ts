import { RetryLater } from '@app/jobs';

const betweenMessagesMs = 1000 / 30;
const betweenMessagesToOneChatMs = 1000;

/**
 * Telegram allows about 30 messages a second, and one a second to the same chat. This counts for one process; when
 * several of them are too fast together, Telegram answers 429 and `pause` takes care of it.
 */
export class TelegramPace {
  private nextAt = 0;
  private pausedUntil = 0;
  /** Oldest first, so the ones that ran out are found at the front. */
  private readonly nextByChat = new Map<string, number>();

  /** Takes the next free slot and returns how long to wait for it. A pause or a busy chat sends the job back. */
  reserve(chatId: string, now = Date.now()): number {
    for (const [chat, until] of this.nextByChat) {
      if (until > now) break;
      this.nextByChat.delete(chat);
    }
    this.refuseUntil(Math.max(this.pausedUntil, this.nextByChat.get(chatId) ?? 0), now);
    const at = Math.max(now, this.nextAt);
    this.nextAt = at + betweenMessagesMs;
    this.nextByChat.set(chatId, at + betweenMessagesToOneChatMs);
    return at - now;
  }

  /** For a sender that waited for its slot: a pause may have begun in the meantime. */
  refuseWhilePaused(now = Date.now()): void {
    this.refuseUntil(this.pausedUntil, now);
  }

  pause(ms: number, now = Date.now()): void {
    this.pausedUntil = Math.max(this.pausedUntil, now + ms);
  }

  private refuseUntil(time: number, now: number): void {
    if (time > now) throw new RetryLater(time - now, 'Telegram asks for a slower pace');
  }
}
