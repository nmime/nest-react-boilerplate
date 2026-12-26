import { type AddressInfo, createServer, type Socket } from 'node:net';
import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Redis } from './redis';

const elapsed = async (work: () => Promise<unknown>) => {
  const start = performance.now();
  await work();
  return performance.now() - start;
};

describe('Redis without a server', () => {
  it('fails fast with 503 and logs the outage once', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const redis = new Redis('redis://127.0.0.1:1', 'spec');
    const attempt = () => expect(redis.get('key')).rejects.toMatchObject({ code: 'unavailable', status: 503 });
    expect(await elapsed(attempt)).toBeLessThan(1000);
    expect(await elapsed(attempt)).toBeLessThan(100);
    expect(log).toHaveBeenCalledOnce();
    await redis.onApplicationShutdown();
  });

  it('does not hang on a server that never answers, neither on use nor on shutdown', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const sockets: Socket[] = [];
    const server = createServer((socket) => sockets.push(socket)).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    const redis = new Redis(`redis://127.0.0.1:${port}`, 'spec');
    const attempt = () => expect(redis.get('key')).rejects.toMatchObject({ status: 503 });
    expect(await elapsed(attempt)).toBeLessThan(4000);
    expect(await elapsed(attempt)).toBeLessThan(1500);
    expect(await elapsed(() => redis.onApplicationShutdown())).toBeLessThan(1500);
    for (const socket of sockets) socket.destroy();
    server.close();
  });
});
