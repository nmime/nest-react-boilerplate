import type { Locale } from '@app/i18n';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { errorMessage } from '../error-message';
import { catalogs } from '../testing/harness';
import { type Catalogs, createI18n, defineCatalogs } from './i18n';
import { I18nProvider, useFormatters, useI18n } from './i18n-provider';

const speak = (...languages: string[]) => vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);

beforeEach(() => {
  localStorage.clear();
  speak('en-US');
});

describe('first locale', () => {
  it.each<[string, { saved?: string; launch?: string; browser: string[] }, Locale]>([
    ['the saved choice wins', { saved: 'en', launch: 'ru', browser: ['ru'] }, 'en'],
    ['then the launch language', { launch: 'ru', browser: ['en'] }, 'ru'],
    ['then the browser', { launch: 'fr', browser: ['de', 'ru-RU'] }, 'ru'],
    ['then English', { saved: 'xx', browser: ['fr'] }, 'en'],
  ])('%s', async (_name, { saved, launch, browser }, expected) => {
    if (saved) localStorage.setItem('locale', saved);
    speak(...browser);
    const i18n = await createI18n(catalogs, { launchLocale: launch });
    expect(i18n.locale).toBe(expected);
    expect(document.documentElement.lang).toBe(expected);
  });

  it('works without storage and downloads one catalog', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const en = vi.fn(catalogs.en);
    const ru = vi.fn(catalogs.ru);
    const i18n = await createI18n({ en, ru });
    expect(i18n.translator('greeting', { name: 'Ann' })).toBe('Hello, Ann');
    expect(ru).not.toHaveBeenCalled();
  });
});

describe('another locale', () => {
  function Page() {
    const { t, locale } = useI18n();
    const format = useFormatters();
    return <p>{`${locale}: ${t('greeting', { name: 'Ann' })} ${format.number(1.5)}`}</p>;
  }

  it('re-renders and is saved', async () => {
    const i18n = await createI18n(catalogs);
    render(
      <I18nProvider i18n={i18n}>
        <Page />
      </I18nProvider>,
    );
    expect(screen.getByText('en: Hello, Ann 1.5')).toBeInTheDocument();

    await act(() => i18n.setLocale('ru'));

    expect(screen.getByText('ru: Привет, Ann 1,5')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('ru');
    expect(localStorage.getItem('locale')).toBe('ru');
  });

  it('ignores a slow catalog after somebody picked a different language', async () => {
    let finish = (): void => undefined;
    const slow = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const i18n = await createI18n({ ...catalogs, ru: () => slow.then(catalogs.ru) });
    const first = i18n.setLocale('ru');
    await i18n.setLocale('en');
    finish();
    await first;
    expect(i18n.locale).toBe('en');
  });
});

it('types a translation after the English keys, which include the texts of this library', async () => {
  const source = { ...(await catalogs.en()).default, a: 'A' };
  const { a: _missing, ...incomplete } = source;
  // @ts-expect-error a is not translated
  defineCatalogs({ en: async () => ({ default: source }), ru: async () => ({ default: incomplete }) });
  // @ts-expect-error the texts of the library are missing
  defineCatalogs({ en: async () => ({ default: { a: 'A' } }), ru: async () => ({ default: { a: 'А' } }) });
  const load = async () => ({ default: source });
  expectTypeOf(defineCatalogs({ en: load, ru: load })).toEqualTypeOf<Catalogs<keyof typeof source>>();
});

it('says what the API said, and has words of its own only for a failure without an answer', async () => {
  const { translator } = await createI18n(catalogs);
  const answer = {
    type: '',
    title: 'Conflict',
    status: 409,
    code: 'conflict',
    requestId: '',
    detail: 'Reload.',
  } as const;
  expect(errorMessage(translator, new ApiError('conflict', { problem: answer }))).toBe('Conflict. Reload.');
  expect(errorMessage(translator, new ApiError('network'))).toBe('Offline');
  expect(errorMessage(translator, new ApiError('forbidden'))).toBe('Something failed');
  expect(errorMessage(translator, new Error('internal detail'))).toBe('Something failed');
});
