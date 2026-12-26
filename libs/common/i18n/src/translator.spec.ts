import { describe, expect, expectTypeOf, it } from 'vitest';
import { createTranslator } from './translator';

const translateOne = (message: string, params?: Record<string, string | number>, locale: 'en' | 'ru' = 'en') =>
  createTranslator(locale, { message })('message', params);

describe('createTranslator', () => {
  it('fills parameters and keeps missing ones visible', () => {
    expect(translateOne('Hello, {name}!', { name: 'Ann' })).toBe('Hello, Ann!');
    expect(translateOne('Hello, {name}!')).toBe('Hello, {name}!');
    expect(translateOne('{count} left', { count: 0 })).toBe('0 left');
  });

  it('keeps apostrophes as text and unquotes braces', () => {
    expect(translateOne("Don't use '{'{key}'}' or #", { key: 'x' })).toBe("Don't use {x} or #");
  });

  it('chooses English plurals, exact cases first', () => {
    const message = '{count, plural, =0 {No notes} one {# note} other {# notes}}';
    expect([0, 1, 2, 1500].map((count) => translateOne(message, { count }))).toEqual([
      'No notes',
      '1 note',
      '2 notes',
      '1,500 notes',
    ]);
  });

  it('chooses Russian plurals', () => {
    const message = '{count, plural, one {# заметка} few {# заметки} many {# заметок} other {# заметки}}';
    expect([1, 3, 11, 21].map((count) => translateOne(message, { count }, 'ru'))).toEqual([
      '1 заметка',
      '3 заметки',
      '11 заметок',
      '21 заметка',
    ]);
  });

  it('selects by value and nests', () => {
    const message = '{role, select, admin {Admin {name}} other {{count, plural, one {# guest} other {# guests}}}}';
    expect(translateOne(message, { role: 'admin', name: 'Ann' })).toBe('Admin Ann');
    expect(translateOne(message, { role: 'none', count: 2 })).toBe('2 guests');
  });

  it('knows its locale and only accepts keys of the catalog', () => {
    const translate = createTranslator('en', { title: 'Title' });
    expect(translate.locale).toBe('en');
    expectTypeOf(translate).parameter(0).toEqualTypeOf<'title'>();
    // @ts-expect-error an unknown key does not compile and is shown as is
    expect(translate('toString')).toBe('toString');
  });

  it.each(['{name', 'a } b', '{count, plural, one {x}}', '{when, date, short}', '{}'])('rejects %j', (message) => {
    expect(() => translateOne(message)).toThrow(SyntaxError);
  });
});
