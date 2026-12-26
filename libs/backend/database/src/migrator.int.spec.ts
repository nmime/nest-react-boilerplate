import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineEntity, p } from '@mikro-orm/postgresql';
import { Client } from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMigration, migrateUp, migrationStatus } from './migrator';
import { createDatabase, databaseUrl, dropDatabase } from './testing/server';

describe('migrator', () => {
  let name: string;
  let url: string;
  beforeEach(async () => {
    name = await createDatabase();
    url = databaseUrl(name);
  });
  afterEach(() => dropDatabase(name));

  it('builds an empty database once, also when two deployments start together', async () => {
    const { executed, pending } = await migrationStatus(url);
    expect(executed).toEqual([]);
    expect(pending[0]).toBe('Migration20261226000000Baseline');

    const runs = await Promise.all([migrateUp(url), migrateUp(url)]);
    expect(runs.flat()).toEqual(pending);
    expect(await migrationStatus(url)).toEqual({ executed: pending, pending: [] });
  });

  it('waits for another deployment without a snapshot, which would block an index that is built concurrently', async () => {
    const other = new Client({ connectionString: url });
    await other.connect();
    try {
      await other.query(`select pg_advisory_lock(hashtextextended('migrations', 0))`);
      const run = migrateUp(url);
      const waiting = async () => {
        const { rows } = await other.query(
          `select state, backend_xmin from pg_stat_activity
           where datname = current_database() and query like '%pg_try_advisory_xact_lock%' and pid <> pg_backend_pid()`,
        );
        return rows;
      };
      await expect.poll(waiting).toEqual([{ state: 'idle in transaction', backend_xmin: null }]);
      expect((await migrationStatus(url)).executed).toEqual([]);
      await other.query(`select pg_advisory_unlock_all()`);
      expect(await run).not.toEqual([]);
    } finally {
      await other.end();
    }
  });

  it('never creates the database itself', async () => {
    await expect(migrateUp(databaseUrl(`${name}_missing`))).rejects.toThrow('does not exist');
  });

  it('writes the difference to the entities as a new migration', async () => {
    const Example = defineEntity({ name: 'Example', tableName: 'examples', properties: { id: p.uuid().primary() } });
    const directory = await mkdtemp(join(tmpdir(), 'migration-'));
    const create = () => createMigration('AddExamples', { entities: [Example], directory, url });
    try {
      await expect(create()).rejects.toThrow('pending');
      await migrateUp(url);
      const fileName = await create();
      expect(fileName).toMatch(/^Migration\d{14}AddExamples\.ts$/);
      const code = await readFile(join(directory, String(fileName)), 'utf8');
      expect(code).toContain(`class ${fileName?.replace('.ts', '')} extends Migration`);
      expect(code).toContain('create table "examples"');
    } finally {
      await rm(directory, { recursive: true });
    }
  });
});
