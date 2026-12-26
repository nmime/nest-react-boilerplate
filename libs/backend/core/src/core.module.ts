import { type DynamicModule, Module } from '@nestjs/common';
import type { ConfigOf } from './config';
import { HealthController, HealthRegistry } from './health';
import { raiseConnectAttemptTimeout } from './http/outbound';
import { Redis, redisConfig } from './redis';
import { Throttle } from './throttle';

@Module({})
export class CoreModule {
  /** Import once, in the root module of each process. `name` identifies the process to Redis. */
  static forRoot({ name }: { name: string }): DynamicModule {
    raiseConnectAttemptTimeout();
    return {
      module: CoreModule,
      global: true,
      controllers: [HealthController],
      providers: [
        redisConfig.provider,
        HealthRegistry,
        Throttle,
        {
          provide: Redis,
          inject: [redisConfig.token],
          useFactory: ({ REDIS_URL }: ConfigOf<typeof redisConfig>) => new Redis(REDIS_URL, name),
        },
      ],
      exports: [HealthRegistry, Redis, Throttle],
    };
  }
}
