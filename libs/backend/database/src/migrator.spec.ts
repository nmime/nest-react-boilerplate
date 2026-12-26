import { Migration } from '@mikro-orm/migrations';
import { describe, expect, it } from 'vitest';
import { orderedMigrations } from './migrator';

class Example extends Migration {
  override up(): void {}
}

describe('orderedMigrations', () => {
  it('sorts by the timestamp in the file name and names the ledger entry after the file', () => {
    const migrations = orderedMigrations({
      './migrations/Migration20260301000000Later.ts': { Example },
      './migrations/Migration20260201000000Earlier.ts': { note: 'not a migration', Example },
    });
    expect(migrations).toEqual([
      { name: 'Migration20260201000000Earlier', class: Example },
      { name: 'Migration20260301000000Later', class: Example },
    ]);
  });

  it.each([
    ['a file without a migration', './migrations/Migration20260201000000Empty.ts', { Example: class {} }],
    ['a name that would break the order', './migrations/Migration2026AddNotes.ts', { Example }],
  ])('refuses %s', (_, path, exports) => {
    expect(() => orderedMigrations({ [path]: exports })).toThrow(path);
  });
});
