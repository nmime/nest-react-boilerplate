import { expect, it } from 'vitest';
import { catalogProblems } from './catalog';

it('accepts a translation with the same keys and parameters', () => {
  const source = { greeting: 'Hi {name}', notes: '{count, plural, one {# note} other {# notes}}' };
  const translation = {
    greeting: '{name}, привет',
    notes: '{count, plural, one {# заметка} few {# заметки} other {# заметок}}',
  };
  expect(catalogProblems(source, translation)).toEqual([]);
});

it('names every difference', () => {
  expect(catalogProblems({ a: 'A {x}', b: 'B' }, { a: 'А {y}', c: 'В' })).toEqual([
    'b: missing',
    'c: not in the source',
    'a: expected parameters (x), found (y)',
  ]);
});
