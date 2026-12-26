import { catalogProblems } from '@app/i18n';
import { expect, it } from 'vitest';
import en from './en.json';
import ru from './ru.json';

it('has the same messages in every language', () => {
  expect(catalogProblems(en, ru)).toEqual([]);
});
