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

  it('re-renders, is saved, and is handed to the app', async () => {
    const onLocaleChange = vi.fn();
    const i18n = await createI18n(catalogs, { onLocaleChange });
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
    expect(onLocaleChange).toHaveBeenCalledExactlyOnceWith('ru');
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

it('types a translation after the English keys', () => {
  const loaders = { en: async () => ({ default: { a: 'A', b: 'B' } }), ru: async () => ({ default: { a: 'А' } }) };
  // @ts-expect-error b is not translated
  defineCatalogs(loaders);
  expectTypeOf(defineCatalogs({ en: loaders.en, ru: loaders.en })).toEqualTypeOf<Catalogs<'a' | 'b'>>();
});

it('words an error by its code, then by the API, then in general', async () => {
  const { translator } = await createI18n(catalogs);
  const problem = {
    type: '',
    title: '',
    status: 400,
    code: 'conflict',
    requestId: '',
    detail: 'From the API',
  } as const;
  expect(errorMessage(translator, new ApiError('conflict', { problem }))).toBe('Already changed');
  expect(errorMessage(translator, new ApiError('last_owner', { problem }))).toBe('From the API');
  expect(errorMessage(translator, new ApiError('network'))).toBe('Something failed');
  expect(errorMessage(translator, new Error('internal detail'))).toBe('Something failed');
});
