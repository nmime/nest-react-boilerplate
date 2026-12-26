import { AuditModule } from '@app/audit';
import { JobsModule } from '@app/jobs';
import { NotificationsWorkerModule } from '@app/notifications';
import { Module } from '@nestjs/common';
import { BroadcastsController } from './broadcasts.controller';
import { BroadcastsService } from './broadcasts.service';
import { DeliveryHandler } from './delivery.handler';
import { FanOutHandler } from './fan-out.handler';

@Module({ imports: [AuditModule, JobsModule], controllers: [BroadcastsController], providers: [BroadcastsService] })
export class BroadcastsModule {}

@Module({ imports: [JobsModule, NotificationsWorkerModule], providers: [FanOutHandler, DeliveryHandler] })
export class BroadcastsWorkerModule {}
