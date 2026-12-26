import { Migration, Migrator } from '@mikro-orm/migrations';
import { type EntitySchema, type MigrationObject, MikroORM } from '@mikro-orm/postgresql';
import { databaseConfig } from './config';
import { ormOptions } from './orm';
import { sql } from './sql';

const files = import.meta.glob<Record<string, unknown>>('./migrations/Migration*.ts', { eager: true });

type MigrationClass = MigrationObject['class'];
const isMigration = (value: unknown): value is MigrationClass =>
  typeof value === 'function' && value.prototype instanceof Migration;

/** File name without folder and extension is the name in the ledger; its timestamp gives the order. */
export function orderedMigrations(modules: Record<string, Record<string, unknown>>): MigrationObject[] {
  return Object.entries(modules)
    .map(([path, exports]) => {
      const name = path.replace(/^.*\/|\.ts$/g, '');
      const migration = Object.values(exports).find(isMigration);
      if (!/^Migration\d{14}[A-Z]\w*$/.test(name) || !migration) {
        throw new Error(`${path} must be named Migration<YYYYMMDDHHmmss><Name>.ts and export a Migration`);
      }
      return { name, class: migration };
    })
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

async function withOrm<T>(
  url: string,
  entities: readonly EntitySchema[],
  work: (orm: MikroORM) => Promise<T>,
): Promise<T> {
  const orm = await MikroORM.init({
    // Two connections: one holds the advisory lock while the other one migrates.
    ...ormOptions({ url, entities, poolMax: 2, limits: { lock_timeout: 5000 } }),
    extensions: [Migrator],
    migrations: {
      migrationsList: orderedMigrations(files),
      transactional: true,
      allOrNothing: false,
      snapshot: false,
      fileName: (timestamp, name = '') => `Migration${timestamp}${name}`,
      silent: true,
    },
  });
  try {
    return await work(orm);
  } finally {
    await orm.close(true);
  }
}

const configuredUrl = () => databaseConfig.load().DATABASE_URL;
const names = (migrations: readonly { name: string }[]) => migrations.map(({ name }) => name);

/**
 * Applies what is pending, each migration in its own transaction, and returns the names. A statement that cannot get
 * its table lock in 5 seconds fails instead of queueing all traffic behind it; run the command again then.
 */
export function migrateUp(url = configuredUrl()): Promise<string[]> {
  return withOrm(url, [], (orm) =>
    orm.em.fork().transactional(async (em) => {
      // Overlapping deployments take turns. Waiting for the turn may last longer than waiting for a table.
      await sql(
        em,
        `select set_config('lock_timeout', '10min', true), set_config('idle_in_transaction_session_timeout', '0', true)`,
      );
      await sql(em, `select pg_advisory_xact_lock(hashtextextended('migrations', 0))`);
      return names(await orm.migrator.up());
    }),
  );
}

export function migrationStatus(url = configuredUrl()): Promise<{ executed: string[]; pending: string[] }> {
  return withOrm(url, [], async (orm) => ({
    executed: names(await orm.migrator.getExecuted()),
    pending: names(await orm.migrator.getPending()),
  }));
}

/**
 * Development only: writes the difference between the migrated database and the entities as a new file in `directory`
 * and returns its name, or null when there is none. Pass every entity of the product, or missing tables are dropped.
 */
export function createMigration(
  name: string,
  {
    entities,
    directory,
    url = configuredUrl(),
  }: { entities: readonly EntitySchema[]; directory: string; url?: string },
): Promise<string | null> {
  if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) throw new Error('Name the migration in PascalCase, for example AddNoteColor');
  return withOrm(url, entities, async (orm) => {
    const pending = await orm.migrator.getPending();
    if (pending.length > 0) throw new Error('Apply the pending migrations first');
    const { fileName } = await orm.migrator.create(directory, false, false, name);
    return fileName || null;
  });
}
