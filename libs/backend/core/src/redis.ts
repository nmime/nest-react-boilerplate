import { randomUUID } from 'node:crypto';
import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createClient, type RedisClientType } from 'redis';
import { z } from 'zod';
import { defineConfig } from './config';
import { unavailable } from './errors';

export const redisConfig = defineConfig('redis', ({ hardened }) => {
  const url = z.url({ protocol: /^rediss?$/, error: 'must be a redis:// or rediss:// URL' });
  return { REDIS_URL: hardened ? url : url.default('redis://localhost:56379') };
});

const connectTimeoutMs = 2000;
const commandTimeoutMs = 1000;

const incrementScript = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }`;
const releaseScript = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

/**
 * Short-lived shared state: counters, single-use marks, locks. Connects on first use. Every call is bounded and
 * fails with `unavailable` (503) while Redis is away; nothing waits for a reconnect.
 */
export class Redis implements OnApplicationShutdown {
  private readonly logger = new Logger(Redis.name);
  private readonly client: RedisClientType;
  private started?: Promise<void>;
  private healthy = true;

  constructor(url: string, name: string) {
    this.client = createClient({
      url,
      name,
      disableOfflineQueue: true,
      commandOptions: { timeout: commandTimeoutMs, rejectInFlight: true },
      socket: { connectTimeout: connectTimeoutMs, reconnectStrategy: (retries) => Math.min(100 * 2 ** retries, 5000) },
    });
    // Without a listener an `error` event would end the process; one line per outage is enough.
    this.client.on('error', (error: unknown) => {
      if (this.healthy) this.logger.error('Redis is unavailable', error);
      this.healthy = false;
    });
    this.client.on('ready', () => {
      if (!this.healthy) this.logger.log('Redis is back');
      this.healthy = true;
    });
  }

  /** Counts hits in a window that starts with the first one. */
  incrementWithWindow(key: string, windowMs: number): Promise<{ count: number; resetMs: number }> {
    return this.send(async (client) => {
      const reply = await client.eval(incrementScript, { keys: [key], arguments: [`${windowMs}`] });
      const [count, resetMs] = z.tuple([z.number(), z.number()]).parse(reply);
      return { count, resetMs };
    });
  }

  /** True for the one caller that set it. */
  setIfAbsent(key: string, value: string, ttlMs: number): Promise<boolean> {
    return this.send(async (client) => {
      const reply = await client.set(key, value, { condition: 'NX', expiration: { type: 'PX', value: ttlMs } });
      return reply !== null;
    });
  }

  get(key: string): Promise<string | null> {
    return this.send((client) => client.get(key));
  }

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    await this.send((client) => client.set(key, value, { expiration: { type: 'PX', value: ttlMs } }));
  }

  async delete(key: string): Promise<void> {
    await this.send((client) => client.del(key));
  }

  /**
   * Runs `work` unless somebody else holds the lock; undefined means "not ours". The lock ends after `ttlMs`
   * even if the work goes on, so choose more than the work can take.
   */
  async withLock<T>(key: string, ttlMs: number, work: () => Promise<T>): Promise<T | undefined> {
    const owner = randomUUID();
    if (!(await this.setIfAbsent(key, owner, ttlMs))) return undefined;
    try {
      return await work();
    } finally {
      await this.send((client) => client.eval(releaseScript, { keys: [key], arguments: [owner] })).catch((error) =>
        this.logger.warn(`Lock ${key} was not released and ends by itself`, error),
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.started) return;
    if (this.client.isReady) await this.client.close();
    else this.client.destroy();
  }

  private async send<T>(command: (client: RedisClientType) => Promise<T>): Promise<T> {
    await (this.started ??= this.connect());
    try {
      return await command(this.client);
    } catch (error) {
      throw unavailable(undefined, error);
    }
  }

  /** Waits for the first connection, but not longer than one attempt; the client keeps trying by itself. */
  private async connect(): Promise<void> {
    const { promise: waited, resolve } = Promise.withResolvers<void>();
    const timer = setTimeout(resolve, connectTimeoutMs);
    this.client.once('error', resolve);
    const connected = this.client.connect().then(
      () => undefined,
      () => undefined,
    );
    await Promise.race([connected, waited]);
    clearTimeout(timer);
  }
}
