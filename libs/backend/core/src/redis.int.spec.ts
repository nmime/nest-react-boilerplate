import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Redis } from './redis';
import { Throttle } from './throttle';

describe('Redis', () => {
  let redis: Redis;
  const key = () => `spec:${randomUUID()}`;
  beforeAll(() => {
    redis = new Redis(process.env.TEST_REDIS_URL ?? '', 'spec');
  });
  afterAll(() => redis.onApplicationShutdown());

  it('counts in a window that ends by itself', async () => {
    const counter = key();
    const first = await redis.incrementWithWindow(counter, 200);
    const second = await redis.incrementWithWindow(counter, 10_000);
    expect([first.count, second.count]).toEqual([1, 2]);
    expect(second.resetMs).toBeLessThanOrEqual(200);
    await sleep(250);
    expect((await redis.incrementWithWindow(counter, 200)).count).toBe(1);
  });

  it('stores, expires and removes values', async () => {
    const [mark, value] = [key(), key()];
    expect(await Promise.all([redis.setIfAbsent(mark, 'a', 5000), redis.setIfAbsent(mark, 'b', 5000)])).toEqual([
      true,
      false,
    ]);
    expect(await redis.get(mark)).toBe('a');
    await redis.set(value, 'x', 50);
    await sleep(100);
    expect(await redis.get(value)).toBeNull();
    await redis.delete(mark);
    expect(await redis.get(mark)).toBeNull();
  });

  it('gives a lock to one caller, frees it after an error and leaves a successor alone', async () => {
    const lock = key();
    const outer = await redis.withLock(lock, 5000, async () => [
      await redis.withLock(lock, 5000, async () => 'both'),
      'one',
    ]);
    expect(outer).toEqual([undefined, 'one']);
    await expect(redis.withLock(lock, 5000, () => Promise.reject(new Error('failed')))).rejects.toThrow('failed');
    // The work outlives its lock and somebody else takes it.
    await redis.withLock(lock, 50, async () => {
      await sleep(100);
      await redis.set(lock, 'successor', 5000);
    });
    expect(await redis.get(lock)).toBe('successor');
  });

  it('backs the throttle', async () => {
    const throttle = new Throttle(redis);
    const action = key();
    const rule = { limit: 1, windowMs: 5000 };
    await throttle.hit(action, rule);
    await expect(throttle.hit(action, rule)).rejects.toMatchObject({ status: 429 });
    await throttle.reset(action);
    await throttle.hit(action, rule);
  });
});
