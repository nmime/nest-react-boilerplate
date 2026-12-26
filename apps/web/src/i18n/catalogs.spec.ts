import { problemCodes } from '@app/contracts';
import { catalogProblems } from '@app/i18n';
import { expect, it } from 'vitest';
import en from './en.json';
import ru from './ru.json';

it('has every text in every language', () => {
  expect(catalogProblems(en, ru)).toEqual([]);
});

it('explains every problem the API can report', () => {
  const missing = problemCodes.filter((code) => !Object.hasOwn(en, `errors.${code}`));
  expect(missing).toEqual([]);
});
