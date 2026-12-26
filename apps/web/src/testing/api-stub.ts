import {
  authApi,
  type Endpoint,
  type Me,
  meApi,
  type Note,
  type OutputOf,
  type ProblemCode,
  problemType,
} from '@app/contracts';
import { vi } from 'vitest';

export interface SentRequest {
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const problem = (code: ProblemCode, status: number) =>
  json(status, { type: problemType(code), title: code, status, code, requestId: 'r1' });

/** Matches `/api/notes/:id` and returns its parameters. */
function match(endpoint: Endpoint, method: string, pathname: string): Record<string, string> | null {
  const pattern = endpoint.path.replace(/:(\w+)/g, '(?<$1>[^/]+)');
  const found = endpoint.method === method ? new RegExp(`^${pattern}$`).exec(pathname) : null;
  return found && { ...found.groups };
}

/** Replaces the network with answers whose bodies are typed by the contracts. The latest answer for an endpoint wins. */
export function stubApi() {
  const answers: { endpoint: Endpoint; answer: (request: SentRequest) => unknown }[] = [];
  const sent: { endpoint: Endpoint; request: SentRequest }[] = [];

  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    for (const { endpoint, answer } of answers) {
      const params = match(endpoint, init.method ?? 'GET', pathname);
      if (!params) continue;
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      const request = { params, query: Object.fromEntries(searchParams), body };
      sent.push({ endpoint, request });
      const result = await answer(request);
      if (result instanceof Response) return result;
      return result === undefined ? new Response(null, { status: 204 }) : json(endpoint.status, result);
    }
    throw new TypeError(`No answer for ${init.method} ${pathname}`);
  });

  const api = {
    on<E extends Endpoint>(endpoint: E, answer: (request: SentRequest) => OutputOf<E> | Response | Promise<Response>) {
      answers.unshift({ endpoint, answer });
      return api;
    },
    /** What was sent to an endpoint so far. */
    sent: (endpoint: Endpoint) => sent.filter((entry) => entry.endpoint === endpoint).map(({ request }) => request),
  };
  api.on(authApi.options, () => signInOptions);
  api.on(meApi.get, () => problem('unauthorized', 401));
  return api;
}

const signInOptions: OutputOf<typeof authApi.options> = { providers: ['google'], telegramBot: 'example_bot' };

export const ada: Me = {
  id: '01890a5d-ac96-774b-bcce-b302099a8057',
  email: 'ada@example.com',
  emailVerified: true,
  displayName: 'Ada Lovelace',
  locale: 'en',
  roles: ['user'],
  permissions: [],
  hasPassword: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

/** Number 1 to 9; higher is newer. */
export const note = (number: number, content: Partial<Note> = {}): Note => ({
  id: `01890a5d-ac96-774b-bcce-b302099a900${number}`,
  title: `Note ${number}`,
  body: '',
  createdAt: `2026-01-0${number}T00:00:00.000Z`,
  updatedAt: `2026-01-0${number}T00:00:00.000Z`,
  ...content,
});
