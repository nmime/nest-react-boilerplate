import {
  authApi,
  type Endpoint,
  type Me,
  meApi,
  type OutputOf,
  type Problem,
  type ProblemCode,
  problemType,
} from '@app/contracts';
import { vi } from 'vitest';

export interface SentRequest {
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
}

type Reply<E extends Endpoint> = OutputOf<E> | Response;
type Replier<E extends Endpoint> = (request: SentRequest) => Reply<E> | Promise<Reply<E>>;

export const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { ...init, headers: { 'content-type': 'application/json', ...init.headers } });

/** An error answer. Without `extra` it says `<code>. Detail of <code>.` */
export function problem(code: ProblemCode, status: number, extra: Partial<Problem> = {}, headers = {}): Response {
  const body: Problem = {
    type: problemType(code),
    title: code,
    status,
    code,
    detail: `Detail of ${code}.`,
    requestId: 'r1',
    ...extra,
  };
  return json(body, { status, headers: { 'content-type': 'application/problem+json', ...headers } });
}

export const page = <Item>(items: Item[], nextCursor: string | null = null) => ({ items, nextCursor });

/** A signed-in account. */
export const person = (extra: Partial<Me> = {}): Me => ({
  id: '01900000-0000-7000-8000-000000000001',
  email: 'ada@example.com',
  emailVerified: true,
  displayName: 'Ada Lovelace',
  locale: 'en',
  roles: ['user'],
  permissions: [],
  hasPassword: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...extra,
});

/** Matches `/api/things/:id` and returns its parameters. */
function paramsOf(endpoint: Endpoint, method: string, pathname: string): Record<string, string> | null {
  const pattern = endpoint.path.replace(/:(\w+)/g, '(?<$1>[^/]+)');
  const found = endpoint.method === method ? new RegExp(`^${pattern}$`).exec(pathname) : null;
  return found && { ...found.groups };
}

/**
 * Stands in for the API behind `fetch`. The answers are typed by the contracts; the latest one for an endpoint wins.
 * Until told otherwise nobody is signed in.
 */
export function stubApi() {
  const answers: { endpoint: Endpoint; reply: (request: SentRequest) => unknown }[] = [];
  const sent: { endpoint: Endpoint; request: SentRequest }[] = [];

  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    const method = init.method ?? 'GET';
    // As in the server, `/things/stats` is not the thing with the id `stats`.
    const literal = answers.filter(({ endpoint }) => endpoint.path === pathname);
    for (const { endpoint, reply } of [...literal, ...answers]) {
      const params = paramsOf(endpoint, method, pathname);
      if (!params) continue;
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      const request = { params, query: Object.fromEntries(searchParams), body };
      sent.push({ endpoint, request });
      const result = await reply(request);
      // A copy, because a body can be read only once.
      if (result instanceof Response) return result.clone();
      return result === undefined ? new Response(null, { status: 204 }) : json(result, { status: endpoint.status });
    }
    throw new TypeError(`No answer for ${method} ${pathname}`);
  });

  const api = {
    /** Answers with a value, or asks a function for every request. `problem` makes an error of either. */
    on<E extends Endpoint>(endpoint: E, reply: Reply<E> | Replier<E>) {
      const isReplier = (value: Reply<E> | Replier<E>): value is Replier<E> => typeof value === 'function';
      answers.unshift({ endpoint, reply: isReplier(reply) ? reply : () => reply });
      return api;
    },
    /** What was sent to an endpoint so far. */
    sent: (endpoint: Endpoint) => sent.filter((entry) => entry.endpoint === endpoint).map(({ request }) => request),
  };
  return api
    .on(authApi.options, { providers: ['google'], telegramBot: 'example_bot' })
    .on(meApi.get, problem('unauthorized', 401));
}
