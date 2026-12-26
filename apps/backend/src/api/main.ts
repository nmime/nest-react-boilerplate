import { bootstrapHttp } from '@app/core';
import { AppModule } from './app.module';

await bootstrapHttp(AppModule, { name: 'api', port: 3000 });
