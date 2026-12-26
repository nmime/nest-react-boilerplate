import { bootstrapWorker } from '@app/core';
import { WorkerModule } from './worker.module';

await bootstrapWorker(WorkerModule, { name: 'worker', port: 3001 });
