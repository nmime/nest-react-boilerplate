import { describe, expect, it } from 'vitest';
import { isLocale, matchLocale } from './locales';

describe('matchLocale', () => {
  it.each([
    ['ru-RU,ru;q=0.9,en;q=0.8', 'ru'],
    ['en;q=0.5, ru;q=0.7', 'ru'],
    ['ru;q=0, en', 'en'],
    ['de-DE, ru;q=0.2', 'ru'],
    ['fr', 'en'],
    ['*', 'en'],
    ['', 'en'],
    [null, 'en'],
    [undefined, 'en'],
    [['de', 'ru-RU'], 'ru'],
  ] as const)('%j -> %s', (preferred, expected) => {
    expect(matchLocale(preferred)).toBe(expected);
  });
});

describe('isLocale', () => {
  it('accepts only supported locales', () => {
    expect(isLocale('ru')).toBe(true);
    expect(isLocale('ru-RU')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});
