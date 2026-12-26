import { CoreModule } from '@app/core';
import { DatabaseModule } from '@app/database';
import { Module } from '@nestjs/common';
import { entities, workerModules } from '../features';

@Module({ imports: [CoreModule.forRoot({ name: 'worker' }), DatabaseModule.forRoot({ entities }), ...workerModules] })
export class WorkerModule {}
