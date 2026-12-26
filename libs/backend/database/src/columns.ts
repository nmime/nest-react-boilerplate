import { p } from '@mikro-orm/postgresql';
import { v7 } from 'uuid';

/** Version 7 ids grow with time, so "newest first" is `order by id desc`. */
export const newId = (): string => v7();

/** Spread into `properties` of an entity: `{ id: ..., ...timestamps }`. */
export const timestamps = {
  createdAt: p
    .datetime()
    .defaultRaw('now()')
    .onCreate(() => new Date()),
  updatedAt: p
    .datetime()
    .defaultRaw('now()')
    .onCreate(() => new Date())
    .onUpdate(() => new Date()),
};
