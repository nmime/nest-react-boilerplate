import { User } from '@app/auth';
import { timestamps } from '@app/database';
import { defineEntity, type InferEntity, p } from '@mikro-orm/postgresql';

export const Note = defineEntity({
  name: 'Note',
  tableName: 'notes',
  properties: {
    id: p.uuid().primary(),
    userId: () => p.manyToOne(User).mapToPk().fieldName('user_id').deleteRule('cascade'),
    title: p.text(),
    body: p.text(),
    ...timestamps,
  },
  indexes: [{ properties: ['userId', 'id'] }],
});
export type Note = InferEntity<typeof Note>;

export const notesEntities = [Note];
