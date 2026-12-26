import { expect, it } from 'vitest';
import { type Names, renameText } from './rename.ts';

const from: Names = { name: 'Old Product', slug: 'old-product', scope: '@old', database: 'old' };
const to: Names = { name: 'Cash $& Co', slug: 'cash-co', scope: '@cash', database: 'cash_db' };

it.each([
  [`import x from '@old/core';`, `import x from '@cash/core';`],
  ['<title>Old Product admin</title>', '<title>Cash $& Co admin</title>'],
  ['image: ghcr.io/me/old-product-web', 'image: ghcr.io/me/cash-co-web'],
  ['postgresql://old:old@localhost:55432/old', 'postgresql://old:old@localhost:55432/cash_db'],
  ['postgresql://old:old@localhost:55432/older', 'postgresql://old:old@localhost:55432/older'],
  ['POSTGRES_DB: old', 'POSTGRES_DB: cash_db'],
  ['POSTGRES_USER: old', 'POSTGRES_USER: old'],
  ["['CMD', 'pg_isready', '-U', 'old', '-d', 'old']", "['CMD', 'pg_isready', '-U', 'old', '-d', 'cash_db']"],
  [
    'x dropdb -U old --force old && y createdb -U old old && z',
    'x dropdb -U old --force cash_db && y createdb -U old cash_db && z',
  ],
  ['an old habit', 'an old habit'],
])('%s', (text, expected) => {
  expect(renameText(text, from, to)).toBe(expected);
});
