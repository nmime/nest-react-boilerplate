import { User } from '@app/auth';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { Note } from '@app/notes';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { entities } from '../features';
import { runCli } from './cli';

describe('cli with a database', () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase({ entities });
  });
  beforeEach(async () => {
    await database.clear();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => database?.close());

  const rolesOf = async (email: string) => (await database.em().findOneOrFail(User, { email })).roles;

  it('has the tables all entities together describe', async () => {
    expect(await database.schemaDiff()).toBe('');
  });

  it('seeds once, however often it runs', async () => {
    expect(await runCli(['seed'])).toBe(0);
    const count = async () => [await database.em().count(User), await database.em().count(Note)];
    const seeded = await count();
    expect(seeded).toEqual([2, 3]);
    expect(await runCli(['seed'])).toBe(0);
    expect(await count()).toEqual(seeded);
  });

  it('makes a confirmed account an owner, and fails for an unknown one', async () => {
    await runCli(['seed']);
    expect(await runCli(['grant-role', '--email', 'user@example.com', '--role', 'owner'])).toBe(0);
    expect(await rolesOf('user@example.com')).toContain('owner');
    expect(await runCli(['grant-role', '--email', 'nobody@example.com', '--role', 'owner'])).toBe(1);
  });
});
