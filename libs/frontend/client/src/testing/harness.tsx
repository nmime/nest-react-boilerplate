import type { Me, Problem, ProblemCode } from '@app/contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { createAppQueryClient } from '../api/query-client';
import { createI18n, defineCatalogs } from '../i18n/i18n';
import { I18nProvider } from '../i18n/i18n-provider';

export const catalogs = defineCatalogs({
  en: async () => ({
    default: { greeting: 'Hello, {name}', 'errors.conflict': 'Already changed', 'errors.unknown': 'Something failed' },
  }),
  ru: async () => ({
    default: { greeting: 'Привет, {name}', 'errors.conflict': 'Уже изменено', 'errors.unknown': 'Ошибка' },
  }),
});

export const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { ...init, headers: { 'content-type': 'application/json', ...init.headers } });

export function problem(code: ProblemCode, status: number, extra: Partial<Problem> = {}, headers = {}) {
  const body = { type: `urn:problem:${code}`, title: code, status, code, requestId: 'r1', ...extra };
  return json(body, { status, headers: { 'content-type': 'application/problem+json', ...headers } });
}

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

export const account = (id: string, permissions: Me['permissions'] = []): Me => ({
  id,
  email: `${id}@example.com`,
  emailVerified: true,
  displayName: id,
  locale: 'en',
  roles: ['user'],
  permissions,
  hasPassword: true,
  createdAt: '2026-01-01T00:00:00.000Z',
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
