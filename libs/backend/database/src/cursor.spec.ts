import { AppError } from '@app/core';
import { describe, expect, it } from 'vitest';
import { newId } from './columns';
import { decodeCursor, encodeCursor, idFromCursor, pageById } from './cursor';

const problemOf = (act: () => unknown) => {
  try {
    act();
  } catch (error) {
    return error instanceof AppError ? error.status : error;
  }
  return 'nothing thrown';
};

describe('cursor', () => {
  it('survives the round trip and needs no escaping in a URL', () => {
    const cursor = encodeCursor(['a/b?ü', 42]);
    expect(encodeURIComponent(cursor)).toBe(cursor);
    expect(decodeCursor(cursor)).toEqual(['a/b?ü', '42']);
  });

  it.each(['', '%%%', 'bm90IGpzb24', encodeCursor([]), Buffer.from('{"a":1}').toString('base64url')])(
    'answers 400 to the broken cursor "%s"',
    (cursor) => {
      expect(problemOf(() => decodeCursor(cursor))).toBe(400);
    },
  );

  it('accepts only an id in the cursor of a list ordered by id', () => {
    const id = newId();
    expect(idFromCursor(undefined)).toBeUndefined();
    expect(idFromCursor(encodeCursor([id]))).toBe(id);
    expect(problemOf(() => idFromCursor(encodeCursor(["1' or true"])))).toBe(400);
  });
});

describe('pageById', () => {
  const rows = [{ id: '3' }, { id: '2' }, { id: '1' }];

  it('points at the last shown row while there is more', () => {
    expect(pageById(rows, 2, ({ id }) => id)).toEqual({ items: ['3', '2'], nextCursor: encodeCursor(['2']) });
  });

  it('has no next page when the rows fit exactly, and for an empty list', () => {
    expect(pageById(rows, 3, ({ id }) => id).nextCursor).toBeNull();
    expect(pageById([], 3, String)).toEqual({ items: [], nextCursor: null });
  });
});
