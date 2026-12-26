import { HealthRegistry } from '@app/core';
import { EntityManager, type EntitySchema, PostgreSqlDriver } from '@mikro-orm/postgresql';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { type DynamicModule, Module } from '@nestjs/common';
import { type DatabaseConfig, databaseConfig } from './config';
import { ormOptions, runtimeLimits } from './orm';
import { UnitOfWork } from './unit-of-work';

/**
 * One pool per process. Every HTTP request gets its own EntityManager behind the injected one; code outside a request
 * uses `UnitOfWork`. The pool closes last, after requests, jobs and periodic tasks have ended.
 */
@Module({})
export class DatabaseModule {
  constructor(health: HealthRegistry, em: EntityManager) {
    health.register('database', async (signal) => {
      await em.fork().execute('select 1', [], { signal });
    });
  }

  static forRoot({ entities }: { entities: readonly EntitySchema[] }): DynamicModule {
    return {
      module: DatabaseModule,
      global: true,
      imports: [
        MikroOrmModule.forRootAsync({
          driver: PostgreSqlDriver,
          providers: [databaseConfig.provider],
          inject: [databaseConfig.token],
          useFactory: ({ DATABASE_URL, DATABASE_POOL_MAX }: DatabaseConfig) =>
            ormOptions({ url: DATABASE_URL, poolMax: DATABASE_POOL_MAX, entities, limits: runtimeLimits }),
        }),
      ],
      providers: [UnitOfWork],
      exports: [UnitOfWork],
    };
  }
}
