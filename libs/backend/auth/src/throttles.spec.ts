import type { Throttle } from '@app/core';
import { describe, expect, it, vi } from 'vitest';
import { AuthThrottles, inEvenTime, networkOf } from './throttles';

describe('throttles', () => {
  it('count the addresses of one IPv6 customer together', () => {
    expect(networkOf('10.0.0.1')).toBe('10.0.0.1');
    expect(networkOf('::ffff:10.0.0.1')).toBe('::ffff:10.0.0.1');
    expect(networkOf('2001:DB8:1:2:a:b:c:d')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:db8:1:2::9')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:db8:1:3::9')).not.toBe(networkOf('2001:db8:1:2::9'));
  });

  it('forget failed sign-ins of one address and account after a success, but not those of the address', async () => {
    const throttle = { hit: vi.fn(), reset: vi.fn() };
    const throttles = new AuthThrottles(throttle as unknown as Throttle);
    await throttles.login('a@example.com', '10.0.0.1');
    await throttles.loginSucceeded('a@example.com', '10.0.0.1');
    const [[perAddress], [perAccount]] = throttle.hit.mock.calls as [[string], [string]];
    expect(perAddress).not.toContain('a@example.com');
    expect(throttle.reset.mock.calls).toEqual([[perAccount]]);
  });

  it('answer no sooner when there was nothing to do', async () => {
    const started = performance.now();
    expect(await inEvenTime(async () => 1)).toBe(1);
    expect(performance.now() - started).toBeGreaterThan(290);
    await expect(inEvenTime(() => Promise.reject(new Error('x')))).rejects.toThrow('x');
  });
});
