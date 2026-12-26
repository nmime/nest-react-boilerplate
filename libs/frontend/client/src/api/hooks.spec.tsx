import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, page as pageOf, problem } from '../testing/api';
import { createHarness, stubFetch } from '../testing/harness';
import { type Thing, thingsApi } from '../testing/things';
import { useApiInfiniteQuery, useApiMutation, useApiQuery } from './hooks';

const thing = (id: string): Thing => ({ id, title: id });
const page = (ids: string[], nextCursor: string | null = null) => json(pageOf(ids.map(thing), nextCursor));

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

describe('reads', () => {
  it('caches every request separately', async () => {
    const fetchMock = stubFetch((url) => json(thing(url.slice(-1))));
    const { run } = await createHarness();
    const { result } = run(() => [
      useApiQuery(thingsApi.get, { params: { id: '1' } }),
      useApiQuery(thingsApi.get, { params: { id: '2' } }),
    ]);
    await waitFor(() => expect(result.current.map(({ data }) => data?.id)).toEqual(['1', '2']));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('tries a temporary failure once more, after the time the API asked for', async () => {
    const answers = [problem('rate_limited', 429, {}, { 'retry-after': '4' }), json(thing('1'))];
    const fetchMock = stubFetch(() => answers.shift() ?? json({}));
    const { run } = await createHarness();
    const { result } = run(() => useApiQuery(thingsApi.get, { params: { id: '1' } }));

    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(result.current.data?.id).toBe('1');
  });

  it.each([
    ['gives up after the second failure', () => problem('unavailable', 503), 2],
    ['does not repeat a final answer', () => problem('not_found', 404), 1],
    ['does not wait for a long Retry-After', () => problem('rate_limited', 429, {}, { 'retry-after': '60' }), 1],
  ])('%s', async (_name, answer, calls) => {
    const fetchMock = stubFetch(answer);
    const { run, onError } = await createHarness();
    const { result } = run(() => useApiQuery(thingsApi.get, { params: { id: '1' } }));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(result.current.isError).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    expect(onError).not.toHaveBeenCalled();
  });

  it('joins the pages of a list and keeps the filters', async () => {
    const fetchMock = stubFetch((url) => (url.includes('cursor') ? page(['2']) : page(['1'], 'next')));
    const { run } = await createHarness();
    const { result } = run(() => ({
      list: useApiInfiniteQuery(thingsApi.list, { query: { search: 'a' } }),
      // The same request as a plain query must not share the cached value.
      first: useApiQuery(thingsApi.list, { query: { search: 'a' } }),
    }));
    await waitFor(() => expect(result.current.list.hasNextPage).toBe(true));
    await act(() => result.current.list.fetchNextPage());

    await waitFor(() => expect(result.current.list.data?.map(({ id }) => id)).toEqual(['1', '2']));
    expect(result.current.list.hasNextPage).toBe(false);
    expect(result.current.first.data?.items).toHaveLength(1);
    expect(fetchMock.requests()).toContain('GET /api/things?search=a&cursor=next');
  });
});

describe('mutations', () => {
  it('reload every request of the invalidated endpoints and nothing else', async () => {
    const fetchMock = stubFetch((url, { method }) =>
      method !== 'GET' ? json(thing('9'), { status: 201 }) : url.endsWith('/1') ? json(thing('1')) : page(['1']),
    );
    const { run } = await createHarness();
    const { result } = run(() => ({
      all: useApiQuery(thingsApi.list, {}),
      filtered: useApiInfiniteQuery(thingsApi.list, { query: { search: 'a' } }),
      one: useApiQuery(thingsApi.get, { params: { id: '1' } }),
      create: useApiMutation(thingsApi.create, { invalidates: [thingsApi.list] }),
    }));
    await waitFor(() => expect(Object.values(result.current).filter(({ isSuccess }) => isSuccess)).toHaveLength(3));
    fetchMock.mockClear();

    await act(() => result.current.create.mutateAsync({ body: { title: 'New' } }));

    expect(fetchMock.requests()).toEqual(['POST /api/things', 'GET /api/things', 'GET /api/things?search=a']);
  });

  it('are never repeated and report the failure once, in words', async () => {
    const fetchMock = stubFetch(() => problem('unavailable', 503, { detail: 'Maintenance' }));
    const { run, onError } = await createHarness();
    const { result } = run(() => useApiMutation(thingsApi.create));
    act(() => result.current.mutate({ body: { title: 'New' } }));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledExactlyOnceWith(
      'unavailable. Maintenance',
      expect.objectContaining({ code: 'unavailable' }),
    );
  });

  it('stay quiet when the form shows the error', async () => {
    stubFetch(() => problem('conflict', 409));
    const { run, onError } = await createHarness();
    const { result } = run(() => useApiMutation(thingsApi.create, { silentError: true }));
    act(() => result.current.mutate({ body: { title: 'New' } }));
    await waitFor(() => expect(result.current.error?.code).toBe('conflict'));
    expect(onError).not.toHaveBeenCalled();
  });
});
