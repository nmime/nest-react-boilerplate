import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { clientKey, RateLimiter } from './rate-limit';

describe('clientKey', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002::1', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['fe80::1%en0', 'fe80:0:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['unknown', 'unknown'],
  ])('groups %s as %s', (address, key) => {
    expect(clientKey(address)).toBe(key);
  });
});

describe('RateLimiter', () => {
  it('allows a burst, then the sustained rate, per client', () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const limiter = new RateLimiter({ burst: 2, perSecond: 10 });
    expect([limiter.take('a', 0), limiter.take('a', 0)]).toEqual([0, 0]);
    expect(limiter.take('a', 0)).toBe(100);
    expect(limiter.take('a', 50)).toBeCloseTo(50);
    expect(warn).toHaveBeenCalledOnce();
    expect(limiter.take('b', 50)).toBe(0);
    expect(limiter.take('a', 101)).toBe(0);
    expect(limiter.take('a', 101)).toBeGreaterThan(0);
  });

  it('starts over with a full bucket after a quiet time', () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const limiter = new RateLimiter({ burst: 2, perSecond: 1 });
    for (const _ of [1, 2, 3]) limiter.take('a', 10_000);
    expect([limiter.take('a', 60_000), limiter.take('a', 60_000)]).toEqual([0, 0]);
    expect(limiter.take('a', 60_000)).toBeGreaterThan(0);
  });
});
