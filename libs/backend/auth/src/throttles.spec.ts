import type { Throttle } from '@app/core';
import { describe, expect, it, vi } from 'vitest';
import { AuthThrottles, inEvenTime } from './throttles';

describe('throttles', () => {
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
