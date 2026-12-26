import { expect, it } from 'vitest';
import { containing } from './sql';

it('takes the special characters of a pattern literally', () => {
  expect(containing('50%_a\\b')).toBe('%50\\%\\_a\\\\b%');
});
