import {
  type Endpoint,
  type Me,
  meApi,
  type OutputOf,
  permissionsOf,
  type Problem,
  type ProblemCode,
  problemType,
  type Role,
} from '@app/contracts';
import { vi } from 'vitest';

export interface SentRequest {
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
}

export class Failure {
  constructor(
    readonly code: ProblemCode,
    readonly status: number,
    readonly extra: Partial<Problem> = {},
  ) {}
}

type Reply<E extends Endpoint> = OutputOf<E> | Failure;
type Replier<E extends Endpoint> = (request: SentRequest) => Reply<E> | Promise<Reply<E>>;
interface Answer {
  endpoint: Endpoint;
  reply: (request: SentRequest) => unknown;
}

const pathParams = (pattern: string, path: string) =>
  new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`).exec(path);

/** Stands in for the API behind `fetch`. The answers are typed by the contracts; the latest one for an endpoint wins. */
export function stubApi() {
  const answers: Answer[] = [];
  const sent: { endpoint: Endpoint; request: SentRequest }[] = [];

  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    // As in the server, `/users/stats` is not the user with the id `stats`.
    const literalFirst = answers.toSorted(
      (a, b) => Number(b.endpoint.path === pathname) - Number(a.endpoint.path === pathname),
    );
    for (const { endpoint, reply } of literalFirst) {
      const match = endpoint.method === init.method && pathParams(endpoint.path, pathname);
      if (!match) continue;
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      const request = { params: { ...match.groups }, query: Object.fromEntries(searchParams), body };
      sent.push({ endpoint, request });
      const result = await reply(request);
      if (result instanceof Failure) {
        const { code, status, extra } = result;
        const problem: Problem = { type: problemType(code), title: code, code, status, requestId: 'r1', ...extra };
        return Response.json(problem, { status, headers: { 'content-type': 'application/problem+json' } });
      }
      return result === undefined ? new Response(null, { status: 204 }) : Response.json(result);
    }
    throw new Error(`No answer for ${init.method} ${url}`);
  });

  const api = {
    on<E extends Endpoint>(endpoint: E, reply: Reply<E> | Replier<E>) {
      const isReplier = (value: Reply<E> | Replier<E>): value is Replier<E> => typeof value === 'function';
      answers.unshift({ endpoint, reply: isReplier(reply) ? reply : () => reply });
      return api;
    },
    sent: (endpoint: Endpoint) => sent.filter((entry) => entry.endpoint === endpoint).map(({ request }) => request),
  };
  return api;
}
export type ApiStub = ReturnType<typeof stubApi>;

export const page = <Item>(items: Item[], nextCursor: string | null = null) => ({ items, nextCursor });

export const signedIn = (...roles: Role[]): Me => ({
  id: '01900000-0000-7000-8000-000000000001',
  email: 'ann@example.com',
  emailVerified: true,
  displayName: 'Ann Admin',
  locale: 'en',
  roles,
  permissions: [...permissionsOf(roles)],
  hasPassword: true,
  createdAt: '2026-01-01T00:00:00.000Z',
});
export const signedOut = new Failure('unauthorized', 401);

export const asRole = (...roles: Role[]) => stubApi().on(meApi.get, signedIn(...roles));
