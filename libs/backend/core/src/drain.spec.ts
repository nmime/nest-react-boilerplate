import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drainOnSignals } from './drain';
import { createTestApp } from './testing';

describe('drainOnSignals', () => {
  let app: NestFastifyApplication;
  const exit = vi.fn();
  beforeEach(async () => {
    app = await createTestApp({});
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    exit.mockReset();
    vi.spyOn(process, 'exit').mockImplementation(exit as never);
    drainOnSignals(app, 5000);
  });
  afterEach(async () => {
    process.removeAllListeners('SIGTERM').removeAllListeners('SIGINT');
    vi.useRealTimers();
    await app.close();
  });

  it('withdraws readiness, keeps serving during the delay, then closes and exits', async () => {
    const close = vi.spyOn(app, 'close');
    process.emit('SIGTERM');
    expect((await app.inject('/ready')).statusCode).toBe(503);
    expect((await app.inject('/live')).statusCode).toBe(200);
    await vi.advanceTimersByTimeAsync(4999);
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(exit).toHaveBeenCalledExactlyOnceWith(0));
    expect(close).toHaveBeenCalledOnce();
  });

  it('exits at once on a second signal', () => {
    process.emit('SIGTERM');
    process.emit('SIGINT');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('exits with an error when closing fails', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const close = vi.spyOn(app, 'close').mockRejectedValueOnce(new Error('stuck'));
    process.emit('SIGTERM');
    await vi.advanceTimersByTimeAsync(5000);
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(close).toHaveBeenCalledOnce();
  });
});
