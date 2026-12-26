import {
  DefaultLogger,
  defineConfig,
  type EntitySchema,
  type LoggerNamespace,
  type Options,
  UnderscoreNamingStrategy,
} from '@mikro-orm/postgresql';
import { Logger } from '@nestjs/common';
import type { PoolConfig } from 'pg';

type IndexKind = Parameters<UnderscoreNamingStrategy['indexName']>[2];
const prefixes: Partial<Record<IndexKind, string>> = { index: 'ix', unique: 'uq', foreign: 'fk', check: 'ck' };

/** Columns by the MikroORM default; constraints as `ix__table__column_column`; migrations as `Migration<time><Name>`. */
export class NamingStrategy extends UnderscoreNamingStrategy {
  override indexName(table: string, columns: string[], kind: IndexKind): string {
    const prefix = prefixes[kind];
    return prefix ? `${prefix}__${table}__${columns.join('_')}` : super.indexName(table, columns, kind);
  }

  override classToMigrationName(timestamp: string, name = ''): string {
    return `Migration${timestamp}${name}`;
  }
}

/** Dropped connections and failed rollbacks are reported by the ORM as warnings that are off by default. */
class OrmLogger extends DefaultLogger {
  private readonly logger = new Logger('MikroORM');

  override warn(_namespace: LoggerNamespace | (string & {}), message: string): void {
    this.logger.warn(message);
  }

  override error(_namespace: LoggerNamespace | (string & {}), message: string): void {
    this.logger.error(message);
  }
}

interface OrmSettings {
  url: string;
  poolMax: number;
  entities: readonly EntitySchema[];
  limits: Pick<PoolConfig, 'statement_timeout' | 'idle_in_transaction_session_timeout' | 'lock_timeout'>;
}

export const runtimeLimits = { statement_timeout: 30_000, idle_in_transaction_session_timeout: 30_000 };

export function ormOptions({ url, poolMax, entities, limits }: OrmSettings): Options {
  return defineConfig({
    clientUrl: url,
    entities: [...entities],
    namingStrategy: NamingStrategy,
    discovery: { warnWhenNoEntities: false },
    // By default the first connection creates a missing database, which would hide a wrong URL.
    ensureDatabase: false,
    pool: { max: poolMax },
    // The connect timeout also limits how long a query waits for a free connection of the pool.
    // Without the delay the system waits two hours before it finds out that an answer will never come.
    driverOptions: { connectionTimeoutMillis: 10_000, keepAlive: true, keepAliveInitialDelayMillis: 10_000, ...limits },
    loggerFactory: (options) => new OrmLogger(options),
  });
}
