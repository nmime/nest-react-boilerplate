import { badRequest } from '@app/core';
import { validate } from 'uuid';

/** Position in a keyset-ordered list; opaque to clients. */
export function encodeCursor(value: readonly (string | number)[]): string {
  return Buffer.from(JSON.stringify(value.map(String))).toString('base64url');
}

export function decodeCursor(cursor: string): string[] {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    if (Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === 'string')) return value;
  } catch {
    // Not JSON: refused below like any other broken cursor.
  }
  throw badRequest('Unknown page cursor');
}

/** For lists ordered by id: the condition value for `id < ?`, or undefined on the first page. */
export function idFromCursor(cursor: string | undefined): string | undefined {
  if (cursor === undefined) return undefined;
  const [id] = decodeCursor(cursor);
  if (!validate(id)) throw badRequest('Unknown page cursor');
  return id;
}

/** Builds a page of a list ordered by id from `limit + 1` rows: the extra row only says that there is more. */
export function pageById<Row extends { id: string }, Item>(
  rows: readonly Row[],
  limit: number,
  toItem: (row: Row) => Item,
): { items: Item[]; nextCursor: string | null } {
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  return { items: shown.map(toItem), nextCursor: last && rows.length > limit ? encodeCursor([last.id]) : null };
}
