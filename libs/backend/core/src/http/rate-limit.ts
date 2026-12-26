import { isIPv6 } from 'node:net';
import { Logger } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { tooManyRequests } from '../errors';
import { isInternalRequest } from './route';

export interface RateLimit {
  /** Requests a quiet client may send at once. */
  burst: number;
  /** Sustained requests per second. */
  perSecond: number;
}
/** Room for a page load and for an office behind one address; actions worth guarding use `Throttle` as well. */
export const defaultRateLimit: RateLimit = { burst: 300, perSecond: 30 };

/** One IPv6 customer owns at least a /64, so its addresses count together. */
export function clientKey(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (mapped) return mapped;
  if (!isIPv6(address)) return address;
  const [head = '', tail] = address.toLowerCase().split('%')[0]?.split('::') ?? [];
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array<string>(Math.max(0, zeros)).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

/** Token buckets in memory. Each replica counts for itself, so nothing here can fail or wait. */
export class RateLimiter {
  private readonly logger = new Logger(RateLimiter.name);
  private readonly buckets = new Map<string, { tokens: number; at: number; limited: boolean }>();
  private sweptAt = 0;

  constructor(private readonly limit: RateLimit) {}

  /** Takes one token. Returns 0, or how long to wait for the next one. */
  take(key: string, now = performance.now()): number {
    const { burst, perSecond } = this.limit;
    this.sweep(now);
    const bucket = this.buckets.get(key) ?? { tokens: burst, at: now, limited: false };
    this.buckets.set(key, bucket);
    bucket.tokens = Math.min(burst, bucket.tokens + ((now - bucket.at) / 1000) * perSecond);
    bucket.at = now;
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return 0;
    }
    // One line when a client starts to be limited, not one per refused request.
    if (!bucket.limited) this.logger.warn({ client: key }, 'Rate limit reached');
    bucket.limited = true;
    return ((1 - bucket.tokens) / perSecond) * 1000;
  }

  /** Forgets only full buckets: dropping any other would hand its client a fresh burst. */
  private sweep(now: number) {
    const refillMs = (this.limit.burst / this.limit.perSecond) * 1000;
    if (now - this.sweptAt < refillMs) return;
    this.sweptAt = now;
    for (const [key, { at }] of this.buckets) if (now - at >= refillMs) this.buckets.delete(key);
  }
}

export function rateLimitHook(limit: RateLimit) {
  const limiter = new RateLimiter(limit);
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (isInternalRequest(request)) return;
    const waitMs = limiter.take(clientKey(request.ip));
    if (waitMs > 0) throw tooManyRequests(waitMs);
  };
}
