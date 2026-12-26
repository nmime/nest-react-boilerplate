import { endpoint, meApi } from '@app/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { json, problem } from '../testing/api';
import { hang, stubFetch } from '../testing/harness';
import { thingsApi } from '../testing/things';
import { createApiClient } from './api-client';

const onUnauthorized = vi.fn();
const api = createApiClient({ locale: () => 'ru', onUnauthorized });
const search = endpoint({
  method: 'GET',
  path: '/api/groups/:group/things',
  access: 'user',
  summary: 'Test',
  params: z.object({ group: z.string() }),
  query: z.object({ tag: z.array(z.string()).optional(), search: z.string().optional(), limit: z.number().optional() }),
  response: z.object({ ok: z.boolean() }),
});

afterEach(() => vi.useRealTimers());

describe('request', () => {
  it('encodes path parameters, repeats arrays and leaves undefined out', async () => {
    const fetchMock = stubFetch(() => json({ ok: true }));
    const request = { params: { group: 'a/b?c' }, query: { tag: ['x', 'y z'], search: undefined, limit: 5 } };

    await expect(api.call(search, request)).resolves.toEqual({ ok: true });

    expect(fetchMock.requests()).toEqual(['GET /api/groups/a%2Fb%3Fc/things?tag=x&tag=y+z&limit=5']);
  });

  it('refuses a path parameter that would change the endpoint', async () => {
    stubFetch(() => json({}));
    await expect(api.call(search, { params: { group: '..' } })).rejects.toThrow(TypeError);
  });

  it('sends the language, a request id and the JSON body', async () => {
    const fetchMock = stubFetch(() => json({}, { status: 201 }));

    await api.call(thingsApi.create, { body: { title: 'A' } });

    const init = fetchMock.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(init?.body).toBe('{"title":"A"}');
    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('accept-language')).toBe('ru');
    expect(headers.get('x-request-id')).toMatch(/^[\da-f]{32}$/);
  });

  it('sends an empty object when an all-optional body is left out', async () => {
    const fetchMock = stubFetch(() => json({}));
    await api.call(meApi.update, {});
    expect(fetchMock.mock.calls[0]?.[1].body).toBe('{}');
  });
});

describe('answer', () => {
  it('returns nothing for 204', async () => {
    stubFetch(() => new Response(null, { status: 204 }));
    await expect(api.call(thingsApi.remove, { params: { id: '1' } })).resolves.toBeUndefined();
  });

  it.each([
    ['an HTML page', () => new Response('<!doctype html>', { status: 200 })],
    ['an empty answer', () => new Response(null, { status: 204 })],
  ])('rejects %s where the endpoint promises data', async (_name, answer) => {
    stubFetch(answer);
    await expect(api.call(meApi.get, {})).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('turns a problem body into an ApiError', async () => {
    stubFetch(() => problem('rate_limited', 429, { detail: 'Slow down' }, { 'retry-after': '3' }));
    await expect(api.call(meApi.get, {})).rejects.toMatchObject({
      name: 'ApiError',
      status: 429,
      code: 'rate_limited',
      message: 'Slow down',
      retryAfterMs: 3000,
      problem: { requestId: 'r1' },
    });
  });

  it('names a proxy error by its status', async () => {
    stubFetch(() => new Response('<h1>Bad gateway</h1>', { status: 502 }));
    await expect(api.call(meApi.get, {})).rejects.toMatchObject({ status: 502, code: 'unavailable', problem: null });
  });

  it('reports an ended session, but not a wrong password or the 401 of a proxy', async () => {
    stubFetch(() => problem('invalid_credentials', 401));
    await expect(api.call(meApi.get, {})).rejects.toMatchObject({ code: 'invalid_credentials' });
    stubFetch(() => new Response('', { status: 401 }));
    await expect(api.call(meApi.get, {})).rejects.toMatchObject({ code: 'internal' });
    expect(onUnauthorized).not.toHaveBeenCalled();

    stubFetch(() => problem('unauthorized', 401));
    await expect(api.call(meApi.get, {})).rejects.toMatchObject({ code: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledWith(meApi.get);
  });
});

describe('no answer', () => {
  it('gives up after the timeout', async () => {
    vi.useFakeTimers();
    stubFetch(hang);
    const outcome = expect(api.call(meApi.get, {})).rejects.toMatchObject({ code: 'timeout', status: 0 });
    await vi.advanceTimersByTimeAsync(15_000);
    await outcome;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes on the abort of the caller', async () => {
    stubFetch(hang);
    const controller = new AbortController();
    const outcome = expect(api.call(meApi.get, {}, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    controller.abort();
    await outcome;
  });

  it('reports a lost connection', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(api.call(meApi.get, {})).rejects.toMatchObject({ code: 'network' });
  });
});
