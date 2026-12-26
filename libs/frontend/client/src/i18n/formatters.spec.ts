import { expect, it } from 'vitest';
import { createFormatters } from './formatters';

const now = new Date('2026-03-10T12:00:00Z');

it.each([
  ['2026-03-10T12:00:00Z', 'now'],
  ['2026-03-10T11:58:30Z', '1 minute ago'],
  ['2026-03-10T09:00:00Z', '3 hours ago'],
  ['2026-03-11T12:00:00Z', 'tomorrow'],
  ['2025-01-10T12:00:00Z', 'last year'],
])('relative %s is %s', (value, expected) => {
  expect(createFormatters('en').relative(value, now)).toBe(expected);
});

it('follows the locale', () => {
  const value = new Date(2026, 2, 10, 15, 5);
  expect(createFormatters('en').date(value)).toBe('Mar 10, 2026');
  expect(createFormatters('en').dateTime(value)).toMatch(/^Mar 10, 2026.*3:05.PM$/);
  expect(createFormatters('ru').dateTime(value)).toContain('15:05');
  expect(createFormatters('ru').number(0.25, { style: 'percent' })).toMatch(/^25.%$/);
});
