import { problemCodes } from '@app/contracts';
import { catalogProblems } from '@app/i18n';
import { expect, it } from 'vitest';
import en from './en.json';
import ru from './ru.json';

it('has a complete Russian translation', () => {
  expect(catalogProblems(en, ru)).toEqual([]);
});

it('words every error the client can meet', () => {
  const codes = [...problemCodes, 'network', 'timeout', 'invalid_response', 'unknown'];
  expect(codes.filter((code) => !Object.hasOwn(en, `errors.${code}`))).toEqual([]);
});
