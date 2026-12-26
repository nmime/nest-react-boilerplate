import { defineEntity, MikroORM, p } from '@mikro-orm/postgresql';
import { describe, expect, it } from 'vitest';
import { timestamps } from './columns';
import { NamingStrategy, ormOptions } from './orm';

const Owner = defineEntity({
  name: 'Owner',
  tableName: 'owners',
  properties: { id: p.uuid().primary(), email: p.text().unique(), ...timestamps },
});
const LineItem = defineEntity({
  name: 'LineItem',
  tableName: 'line_items',
  properties: {
    id: p.uuid().primary(),
    ownerId: () => p.manyToOne(Owner).mapToPk().fieldName('owner_id').deleteRule('cascade').index(),
    ...timestamps,
  },
});

describe('ormOptions', () => {
  it('derives the names the migrations use, so entities need not repeat them', async () => {
    const orm = await MikroORM.init(
      ormOptions({ url: 'postgresql://u@localhost/app', poolMax: 1, entities: [Owner, LineItem], limits: {} }),
    );
    const ddl = await orm.schema.getCreateSchemaSQL();
    expect(ddl).toContain('constraint "uq__owners__email" unique ("email")');
    expect(ddl).toContain('index "ix__line_items__owner_id"');
    expect(ddl).toContain('constraint "fk__line_items__owner_id" foreign key ("owner_id")');
    // Shared by both entities.
    expect(ddl.match(/"(created|updated)_at" timestamptz not null default now\(\)/g)).toHaveLength(4);
  });

  it('names a generated migration class like its file', () => {
    expect(new NamingStrategy().classToMigrationName('20260201000000', 'AddColor')).toBe(
      'Migration20260201000000AddColor',
    );
  });
});
