import { basename } from 'node:path';
import { startTelemetry } from '@app/core/telemetry';

// Runs before the entry point (`node --import`), which gives the service its name: api, worker or bot.
await startTelemetry(basename(process.argv[1] ?? 'app', '.js'));
