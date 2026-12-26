import type { Throttle, ThrottleRule } from '@app/core';
import { describe, expect, it, vi } from 'vitest';
import { AuthThrottles, inEvenTime } from './throttles';

describe('throttles', () => {
  it('forget failed sign-ins of one address and account after a success, but not those of the address or the account', async () => {
    const throttle = { hit: vi.fn(), reset: vi.fn() };
    const throttles = new AuthThrottles(throttle as unknown as Throttle);
    await throttles.login('a@example.com', '10.0.0.1');
    await throttles.loginSucceeded('a@example.com', '10.0.0.1');
    const hits = throttle.hit.mock.calls as [string, ThrottleRule][];
    const perHour = hits.map(([, { limit, windowMs }]) => (limit * 3_600_000) / windowMs);
    expect(perHour).toEqual([400, 40, 100]);
    const [[perAddress] = [], [both] = [], [perAccount] = []] = hits;
    expect(perAddress).not.toContain('a@example.com');
    expect(perAccount).toBe('login:account:a@example.com');
    expect(throttle.reset.mock.calls).toEqual([[both]]);
  });

  it('answer no sooner when there was nothing to do', async () => {
    const started = performance.now();
    expect(await inEvenTime(async () => 1)).toBe(1);
    expect(performance.now() - started).toBeGreaterThan(290);
    await expect(inEvenTime(() => Promise.reject(new Error('x')))).rejects.toThrow('x');
  });
});
