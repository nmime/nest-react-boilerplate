import type { ModuleMetadata, Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type { FastifyRequest } from 'fastify';
import { CoreModule } from '../core.module';
import { httpConfig } from '../http/config';
import { createAdapter, installHttpKit } from '../http/kit';
import type { RateLimit } from '../http/rate-limit';
import { AppLogger } from '../logger';
import { type Principal, PrincipalResolver } from '../principal';

interface TestAppOptions {
  /** Replaces the real session lookup: who is asking, or null for nobody. */
  principal?: (request: FastifyRequest) => Principal | null;
  /** HTTP settings such as `CORS_ORIGINS`. */
  env?: NodeJS.ProcessEnv;
  rateLimit?: RateLimit;
}

/**
 * An application with the production HTTP kit, ready for `app.inject()`; close it after the test. Takes the root
 * module of a process as it is, or the parts under test, which get `CoreModule` added.
 */
export async function createTestApp(
  subject: Type | ModuleMetadata,
  { principal, env = {}, rateLimit }: TestAppOptions = {},
): Promise<NestFastifyApplication> {
  const parts = typeof subject === 'function' ? { imports: [subject] } : withCore(subject);
  const resolver = { provide: PrincipalResolver, useValue: { resolve: async (r: FastifyRequest) => principal?.(r) } };
  const builder = Test.createTestingModule(
    principal ? { ...parts, providers: [...(parts.providers ?? []), resolver] } : parts,
  );
  if (principal) builder.overrideProvider(PrincipalResolver).useValue(resolver.useValue);
  const testing = await builder.compile();
  const config = httpConfig.load({ NODE_ENV: 'test', ...env });
  const app = testing.createNestApplication<NestFastifyApplication>(createAdapter(config), {
    logger: new AppLogger('test'),
  });
  await installHttpKit(app, config, rateLimit);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

const withCore = (parts: ModuleMetadata): ModuleMetadata => ({
  ...parts,
  imports: [CoreModule.forRoot({ name: 'test' }), ...(parts.imports ?? [])],
});
