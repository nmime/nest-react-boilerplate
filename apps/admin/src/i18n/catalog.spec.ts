import { catalogProblems } from '@app/i18n';
import { expect, it } from 'vitest';
import en from './en.json';
import ru from './ru.json';

it('has a complete Russian translation', () => {
  expect(catalogProblems(en, ru)).toEqual([]);
});
