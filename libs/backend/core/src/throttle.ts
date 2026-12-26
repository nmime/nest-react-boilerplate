import { Injectable, Logger } from '@nestjs/common';
import { tooManyRequests } from './errors';
import { Redis } from './redis';

export interface ThrottleRule {
  limit: number;
  windowMs: number;
}

/**
 * Limits one action (a login, an e-mail) across all replicas. Without Redis it lets everything pass: people can
 * still sign in, and the per-address rate limit of the process stays in force.
 */
@Injectable()
export class Throttle {
  private readonly logger = new Logger(Throttle.name);

  constructor(private readonly redis: Redis) {}

  /** Counts one attempt; throws 429 beyond the limit. */
  async hit(key: string, { limit, windowMs }: ThrottleRule): Promise<void> {
    const window = await this.redis.incrementWithWindow(`throttle:${key}`, windowMs).catch((error: unknown) => {
      this.logger.warn('Not enforced: Redis is unavailable', error);
      return undefined;
    });
    if (window && window.count > limit) throw tooManyRequests(window.resetMs);
  }

  async reset(key: string): Promise<void> {
    await this.redis.delete(`throttle:${key}`).catch((error: unknown) => {
      this.logger.warn('Not reset: Redis is unavailable', error);
    });
  }
}
