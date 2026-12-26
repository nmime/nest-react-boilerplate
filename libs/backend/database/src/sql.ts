import type { EntityManager } from '@mikro-orm/postgresql';

/**
 * Raw SQL on the connection of the current transaction, if there is one. Placeholders are `?`; an array becomes a
 * list for `in (?)`, or `array[?]::text[]`. Write a literal question mark as `\?`.
 *
 * Timestamps come back as strings. Changes that are still waiting in `em` are not visible: flush first.
 */
export async function sql<Row extends object>(
  em: EntityManager,
  text: string,
  params: readonly unknown[] = [],
): Promise<Row[]> {
  // Without parameters the ORM sends the text as it is.
  return em.execute<Row[]>(params.length > 0 ? text : text.replaceAll('\\?', '?'), [...params]);
}

/** For `ilike`: the text itself anywhere in the column. `%`, `_` and `\` lose their special meaning. */
export const containing = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/** For writes that only make sense together with the business change they belong to. */
export function requireTransaction(em: EntityManager, operation: string): void {
  if (!em.isInTransaction()) throw new Error(`${operation} must be called with the EntityManager of a transaction`);
}
