import { Controller, Get, Module } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { defineConfig } from '../config';
import { CoreModule } from '../core.module';
import { AppLogger } from '../logger';
import { bootstrapHttp, bootstrapWorker } from './bootstrap';
import { Internal } from './route';

@Internal()
@Controller()
class HookController {
  @Get('hook')
  hook() {
    return 'ok';
  }
}

@Module({ imports: [CoreModule.forRoot({ name: 'spec' })], controllers: [HookController] })
class SpecModule {}

const needy = defineConfig('needy', () => ({ NEEDY_URL: z.url() }));
@Module({ imports: [CoreModule.forRoot({ name: 'spec' })], providers: [needy.provider] })
class NeedyModule {}

describe('bootstrap', () => {
  let app: NestFastifyApplication | undefined;
  const get = async (path: string) => (await fetch(new URL(path, await app?.getUrl()))).status;
  afterEach(async () => {
    process.removeAllListeners('SIGTERM').removeAllListeners('SIGINT');
    await app?.close();
    app = undefined;
  });

  it('serves the routes of an HTTP process', async () => {
    app = await bootstrapHttp(SpecModule, { name: 'spec', port: 0 });
    expect(await Promise.all(['/hook', '/live', '/ready', '/other'].map(get))).toEqual([200, 200, 200, 404]);
  });

  it('serves only health probes from a worker', async () => {
    app = await bootstrapWorker(SpecModule, { name: 'spec', port: 0 });
    expect(await Promise.all(['/hook', '/live', '/ready', '/other'].map(get))).toEqual([404, 200, 200, 404]);
  });

  it('ends the process with a readable message when the configuration is incomplete', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const fatal = vi.spyOn(AppLogger.prototype, 'fatal');
    await bootstrapHttp(NeedyModule, { name: 'spec', port: 0 });
    expect(fatal).toHaveBeenCalledExactlyOnceWith(
      'Invalid environment for "needy":\n  NEEDY_URL: is required but not set',
    );
    expect(exit).toHaveBeenCalledWith(1);
  });
});
