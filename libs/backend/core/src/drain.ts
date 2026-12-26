import { type INestApplicationContext, Logger } from '@nestjs/common';
import { HealthRegistry } from './health';
import { stopTelemetry } from './telemetry';

/**
 * Stops the process without failing requests: first report "not ready", keep serving while the load balancer
 * notices, then close. A second signal ends the process at once.
 */
export function drainOnSignals(app: INestApplicationContext, delayMs: number): void {
  const logger = new Logger('Shutdown');
  let stopping = false;
  const stop = async (signal: NodeJS.Signals) => {
    if (stopping) process.exit(1);
    stopping = true;
    logger.log(`${signal} received`);
    app.get(HealthRegistry).startDraining();
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    const code = await app.close().then(
      () => 0,
      (error: unknown) => {
        logger.error('Did not close cleanly', error);
        return 1;
      },
    );
    await stopTelemetry();
    process.exit(code);
  };
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => void stop(signal));
}
