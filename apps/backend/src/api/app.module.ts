import { CoreModule } from '@app/core';
import { DatabaseModule } from '@app/database';
import { Module } from '@nestjs/common';
import { apiModules, entities } from '../features';
import { ReferenceController } from './reference.controller';

@Module({
  imports: [CoreModule.forRoot({ name: 'api' }), DatabaseModule.forRoot({ entities }), ...apiModules],
  controllers: [ReferenceController],
})
export class AppModule {}
