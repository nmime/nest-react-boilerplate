import { Controller, Get, Injectable, Logger, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Internal } from './http/route';

type Check = (signal: AbortSignal) => Promise<void>;
const checkTimeoutMs = 1000;

/**
 * What this process cannot serve without. Register only that: a failing check takes every replica out of
 * rotation at once, so a dependency the code can do without (Redis) does not belong here.
 */
@Injectable()
export class HealthRegistry {
  private readonly logger = new Logger(HealthRegistry.name);
  private readonly checks = new Map<string, Check>();
  private readonly running = new Map<string, Promise<void>>();
  private draining = false;

  register(name: string, check: Check): void {
    this.checks.set(name, check);
  }

  startDraining(): void {
    this.draining = true;
  }

  async isReady(): Promise<boolean> {
    if (this.draining) return false;
    const names = [...this.checks.keys()];
    const results = await Promise.allSettled(names.map((name) => this.probe(name)));
    results.forEach((result, index) => {
      if (result.status === 'rejected') this.logger.warn(`Readiness check "${names[index]}" failed`, result.reason);
    });
    return results.every(({ status }) => status === 'fulfilled');
  }

  /** Probes that overlap share one run, also when it hangs: a slow dependency never gets a pile of checks. */
  private async probe(name: string): Promise<void> {
    const signal = AbortSignal.timeout(checkTimeoutMs);
    let run = this.running.get(name);
    if (!run) {
      run = Promise.resolve(this.checks.get(name)?.(signal)).finally(() => this.running.delete(name));
      this.running.set(name, run);
    }
    const { promise: expired, reject } = Promise.withResolvers<void>();
    const timer = setTimeout(() => reject(new Error(`No answer in ${checkTimeoutMs} ms`)), checkTimeoutMs);
    await Promise.race([run, expired]).finally(() => clearTimeout(timer));
  }
}

export const healthPaths: ReadonlySet<string | undefined> = new Set(['/live', '/ready']);

@Internal()
@Controller()
export class HealthController {
  constructor(private readonly health: HealthRegistry) {}

  @Get('live')
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) reply: FastifyReply) {
    const ready = await this.health.isReady();
    reply.status(ready ? 200 : 503);
    return { status: ready ? 'ok' : 'unavailable' };
  }
}
