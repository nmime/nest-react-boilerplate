import { type EntityManager, type EntitySchema, MikroORM } from '@mikro-orm/postgresql';
import { ormOptions, runtimeLimits } from '../orm';
import { sql } from '../sql';
import { createDatabase, databaseUrl, dropDatabase } from './server';

export interface TestDatabase {
  readonly url: string;
  readonly orm: MikroORM;
  /** A fresh EntityManager with an empty identity map, so it always reads what is stored. */
  em(): EntityManager;
  /** Empties every table. */
  clear(): Promise<void>;
  /** The DDL that would turn the migrated tables into what the entities describe; empty when they agree. */
  schemaDiff(): Promise<string>;
  /** Close the app under test first, then this. */
  close(): Promise<void>;
}

/**
 * A migrated database of its own for one spec file: call it in `beforeAll` and `close()` it in `afterAll`. It also
 * becomes `DATABASE_URL`, so a `DatabaseModule` created afterwards connects to it.
 */
export async function createTestDatabase({
  entities = [],
}: { entities?: readonly EntitySchema[] } = {}): Promise<TestDatabase> {
  const name = await createDatabase(process.env.TEST_DATABASE_TEMPLATE);
  const url = databaseUrl(name);
  process.env.DATABASE_URL = url;
  const orm = await MikroORM.init(ormOptions({ url, entities, poolMax: 5, limits: runtimeLimits }));
  const em = () => orm.em.fork();
  return {
    url,
    orm,
    em,
    clear: async () => {
      const tables = await sql<{ name: string }>(
        em(),
        `select quote_ident(tablename) as name from pg_tables where schemaname = 'public' and tablename not like 'mikro_orm%'`,
      );
      await sql(em(), `truncate ${tables.map((table) => table.name).join(', ')}`);
    },
    schemaDiff: async () => (await orm.schema.getUpdateSchemaSQL({ wrap: false, dropTables: false })).trim(),
    close: async () => {
      await orm.close(true);
      await dropDatabase(name);
    },
  };
}
