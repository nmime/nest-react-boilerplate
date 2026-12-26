import { MikroORM } from '@mikro-orm/postgresql';
import { expect, it, vi } from 'vitest';
import { ormOptions } from './orm';
import { containing, sql } from './sql';

it('takes the special characters of a pattern literally', () => {
  expect(containing('50%_a\\b')).toBe('%50\\%\\_a\\\\b%');
});

it.each([
  ['without parameters', `select data \\? 'a'`, [], `select data ? 'a'`],
  ['with parameters', `select data \\? ?`, ['b?'], `select data ? 'b?'`],
])('sends an escaped question mark as itself %s', async (_, text, params, expected) => {
  const orm = await MikroORM.init(
    ormOptions({ url: 'postgresql://u@localhost/app', poolMax: 1, entities: [], limits: {} }),
  );
  const send = vi.spyOn(orm.em.getKysely(), 'executeQuery').mockResolvedValue({ rows: [] });
  await sql(orm.em.fork(), text, params);
  expect(send.mock.calls[0]?.[0]).toMatchObject({ sql: expected });
});
