import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unavailable } from './errors';
import { Redis } from './redis';
import { Throttle } from './throttle';

// Nothing listens on port 1; the client connects on first use only.
const redis = new Redis('redis://127.0.0.1:1', 'spec');
const throttle = new Throttle(redis);
const rule = { limit: 2, windowMs: 60_000 };
afterEach(() => vi.restoreAllMocks());

describe('Throttle', () => {
  it('refuses an attempt beyond the limit and says when to come back', async () => {
    const increment = vi.spyOn(redis, 'incrementWithWindow');
    increment.mockResolvedValueOnce({ count: 2, resetMs: 41_500 });
    await expect(throttle.hit('login:a', rule)).resolves.toBeUndefined();
    increment.mockResolvedValueOnce({ count: 3, resetMs: 41_500 });
    await expect(throttle.hit('login:a', rule)).rejects.toMatchObject({
      code: 'rate_limited',
      status: 429,
      headers: { 'retry-after': '42' },
    });
    expect(increment).toHaveBeenCalledWith('throttle:login:a', 60_000);
  });

  it('lets everything pass with a warning while Redis is away', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.spyOn(redis, 'incrementWithWindow').mockRejectedValue(unavailable());
    vi.spyOn(redis, 'delete').mockRejectedValue(unavailable());
    await throttle.hit('login:a', { limit: 0, windowMs: 1 });
    await throttle.reset('login:a');
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
