import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { createAppQueryClient } from '../api/query-client';
import { createI18n, defineCatalogs } from '../i18n/i18n';
import { I18nProvider } from '../i18n/i18n-provider';

const library = {
  'errors.unknown': 'Something failed',
  'errors.network': 'Offline',
  'errors.timeout': 'Too slow',
  'errors.invalid_response': 'Not understood',
  'errors.internal': 'Broken',
  'errors.unavailable': 'Not available',
  'errors.rate_limited': 'Too fast',
  'errors.sign_in_failed': 'Not signed in',
  'validation.required': 'Fill in',
  'validation.email': 'Not an address',
  'validation.tooShort': 'Shorter than {min}',
  'validation.tooLong': 'Longer than {max}',
  'validation.invalid': 'Wrong',
  'unsaved.title': 'Leave?',
  'unsaved.description': 'Changes will be lost',
  'unsaved.leave': 'Leave',
  'unsaved.stay': 'Stay',
};

export const catalogs = defineCatalogs({
  en: async () => ({ default: { ...library, greeting: 'Hello, {name}' } }),
  ru: async () => ({ default: { ...library, greeting: 'Привет, {name}', 'validation.required': 'Заполните' } }),
});

type Answer = (url: string, init: RequestInit) => Response | Promise<Response>;

/** Replaces the network. Returns the mock; `requests()` lists what was sent as `METHOD /url`. */
export function stubFetch(answer: Answer) {
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => answer(url, init));
  vi.stubGlobal('fetch', fetchMock);
  return Object.assign(fetchMock, {
    requests: () => fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url}`),
  });
}

/** A request that is answered only by its abort signal, as a hung connection. */
export const hang: Answer = (_url, { signal }) =>
  new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });

export async function createHarness() {
  const i18n = await createI18n(catalogs);
  const onError = vi.fn<(message: string, error: Error) => void>();
  const client = createAppQueryClient({ i18n, onError });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>{children}</I18nProvider>
    </QueryClientProvider>
  );
  const run = <Result,>(hook: () => Result) => renderHook(hook, { wrapper });
  return { i18n, onError, client, wrapper, run };
}
