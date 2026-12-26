import { Logger, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { ConfigError, isHardened } from '../config';
import { drainOnSignals } from '../drain';
import { notFound } from '../errors';
import { healthPaths } from '../health';
import { AppLogger } from '../logger';
import { httpConfig } from './config';
import { createAdapter, installHttpKit } from './kit';

interface ProcessOptions {
  /** Shown in every log line. */
  name: string;
  port: number;
}

/** Starts a process that serves its controllers. Ends the process with a readable message when it cannot start. */
export const bootstrapHttp = (module: Type, options: ProcessOptions): Promise<NestFastifyApplication> =>
  start(module, options, false);

/** Starts a process that works in the background. Its port answers health probes and nothing else. */
export const bootstrapWorker = (module: Type, options: ProcessOptions): Promise<NestFastifyApplication> =>
  start(module, options, true);

async function start(module: Type, { name, port }: ProcessOptions, healthOnly: boolean) {
  const logger = new AppLogger(name);
  try {
    const config = httpConfig.load();
    const app = await NestFactory.create<NestFastifyApplication>(module, createAdapter(config), {
      logger,
      abortOnError: false,
    });
    await installHttpKit(app, config);
    // Modules may bring controllers along with the services a worker needs; they stay unreachable here.
    if (healthOnly) {
      app
        .getHttpAdapter()
        .getInstance()
        .addHook('onRequest', async (request) => {
          if (!healthPaths.has(request.routeOptions.url)) throw notFound();
        });
    }
    drainOnSignals(app, config.SHUTDOWN_DRAIN_MS);
    await app.listen(port, isHardened() ? '0.0.0.0' : 'localhost');
    new Logger('Bootstrap').log(`Listening on port ${port}`);
    return app;
  } catch (error) {
    logger.fatal(error instanceof ConfigError ? error.message : error);
    process.exit(1);
  }
}
