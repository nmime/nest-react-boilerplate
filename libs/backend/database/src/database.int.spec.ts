import { HealthRegistry } from '@app/core';
import { createTestApp } from '@app/core/testing';
import { EntityManager } from '@mikro-orm/postgresql';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { newId } from './columns';
import { DatabaseModule } from './database.module';
import { sql } from './sql';
import { createTestDatabase, type TestDatabase } from './testing';
import { UnitOfWork } from './unit-of-work';

describe('database', () => {
  let database: TestDatabase;
  let app: Awaited<ReturnType<typeof createTestApp>>;
  let em: EntityManager;
  let unitOfWork: UnitOfWork;

  beforeAll(async () => {
    database = await createTestDatabase();
    app = await createTestApp({ imports: [DatabaseModule.forRoot({ entities: [] })] });
    em = app.get(EntityManager);
    unitOfWork = app.get(UnitOfWork);
  });
  afterEach(() => database.clear());
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  const insert = (on: EntityManager, target: string) =>
    sql(on, `insert into audit_events (id, action, target_type, target_id) values (?, 'x.made', 'x', ?)`, [
      newId(),
      target,
    ]);
  const targets = async (on: EntityManager) =>
    (await sql<{ target: string }>(on, 'select target_id as target from audit_events order by id')).map(
      ({ target }) => target,
    );

  it('sql joins the open transaction and is rolled back with it', async () => {
    const failed = unitOfWork.run(async (tx) => {
      await insert(tx, 'lost');
      expect(await targets(tx)).toEqual(['lost']);
      expect(await targets(em.fork())).toEqual([]);
      // An injected EntityManager belongs to the same transaction.
      expect(await targets(em)).toEqual(['lost']);
      throw new Error('undo');
    });
    await expect(failed).rejects.toThrow('undo');
    expect(await targets(em)).toEqual([]);

    await unitOfWork.run((tx) => insert(tx, 'kept'));
    expect(await targets(em)).toEqual(['kept']);
  });

  it('sql passes values of every kind safely', async () => {
    const text = `it's "50%" \\ ? ??`;
    const at = new Date('2026-02-03T04:05:06.789Z');
    const [row] = await sql<{ text: string; json: unknown; at: string; listed: boolean; array: string[] }>(
      em,
      `select ?::text as text, ?::jsonb as json, ?::timestamptz as at, 'b' in (?) as listed, array[?]::text[] as array`,
      [text, { text }, at, ['a', 'b'], ['c', text]],
    );
    expect(row).toMatchObject({ text, json: { text }, listed: true, array: ['c', text] });
    expect(new Date(String(row?.at))).toEqual(at);
  });

  it('limits how long a statement and an idle transaction may last', async () => {
    const [limits] = await sql(
      em,
      `select current_setting('statement_timeout') as statement,
              current_setting('idle_in_transaction_session_timeout') as idle`,
    );
    expect(limits).toEqual({ statement: '30s', idle: '30s' });
  });

  it('survives connections killed by the server, idle and in use', async () => {
    const killOthers = () =>
      sql(
        database.em(),
        `select pg_terminate_backend(pid) from pg_stat_activity
         where datname = current_database() and pid <> pg_backend_pid() and backend_type = 'client backend'`,
      );
    await Promise.all([targets(em.fork()), targets(em.fork()), targets(em.fork())]);
    const interrupted = unitOfWork.run(async (tx) => {
      await insert(tx, 'interrupted');
      await killOthers();
      await insert(tx, 'too late');
    });
    await expect(interrupted).rejects.toThrow();

    await expect.poll(() => targets(em.fork()).catch(() => 'broken')).toEqual([]);
    await expect.poll(() => app.get(HealthRegistry).isReady()).toBe(true);
  });
});
