import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HealthRegistry } from './health';
import { createTestApp } from './testing';

describe('health', () => {
  let app: NestFastifyApplication;
  let registry: HealthRegistry;
  beforeEach(async () => {
    app = await createTestApp({});
    registry = app.get(HealthRegistry);
  });
  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
  });
  const probe = async (url: string) => {
    const answer = await app.inject(url);
    return [answer.statusCode, answer.json()];
  };

  it('is ready when every check passes', async () => {
    registry.register('database', async () => {});
    expect(await probe('/ready')).toEqual([200, { status: 'ok' }]);
  });

  it('names a failing check only in the log and stays alive', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    registry.register('database', () => Promise.reject(new Error('connection refused')));
    registry.register('sync', () => {
      throw new Error('thrown, not rejected');
    });
    expect(await probe('/ready')).toEqual([503, { status: 'unavailable' }]);
    expect(warn.mock.calls.map(([text]) => text)).toEqual([
      'Readiness check "database" failed',
      'Readiness check "sync" failed',
    ]);
    expect(await probe('/live')).toEqual([200, { status: 'ok' }]);
  });

  it('gives up on a hanging check after a second and does not start it again meanwhile', async () => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const pending = Promise.withResolvers<void>();
    const check = vi.fn((_signal: AbortSignal) => pending.promise);
    registry.register('database', check);
    const probes = [registry.isReady(), registry.isReady()];
    await vi.advanceTimersByTimeAsync(1000);
    expect(await Promise.all(probes)).toEqual([false, false]);
    const third = registry.isReady();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await third).toBe(false);
    expect(check).toHaveBeenCalledOnce();

    pending.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(await registry.isReady()).toBe(true);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('is not ready while the process drains, but still alive', async () => {
    registry.startDraining();
    expect(await probe('/ready')).toEqual([503, { status: 'unavailable' }]);
    expect(await probe('/live')).toEqual([200, { status: 'ok' }]);
  });
});
