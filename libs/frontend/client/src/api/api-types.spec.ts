import { type Me, meApi, type Page } from '@app/contracts';
import { describe, expectTypeOf, it } from 'vitest';
import { type Thing, thingsApi } from '../testing/things';
import type { ApiClient } from './api-client';
import type { ApiError } from './api-error';
import { useApiInfiniteQuery, useApiMutation, useApiQuery } from './hooks';

// Checked by the type checker; the functions are never called.
describe('types derived from the endpoint', () => {
  it('client', () => {
    const calls = (api: ApiClient) => {
      expectTypeOf(api.call(thingsApi.get, { params: { id: '1' } })).resolves.toEqualTypeOf<Thing>();
      expectTypeOf(api.call(thingsApi.remove, { params: { id: '1' } })).resolves.toEqualTypeOf<void>();
      // @ts-expect-error the id is required
      void api.call(thingsApi.get, {});
      // @ts-expect-error limit is a number
      void api.call(thingsApi.list, { query: { limit: true } });
    };
    expectTypeOf(calls).toBeFunction();
  });

  it('queries', () => {
    const useQueries = () => {
      const list = useApiQuery(thingsApi.list, { query: { search: 'a' } });
      expectTypeOf(list.data).toEqualTypeOf<Page<Thing> | undefined>();
      expectTypeOf(list.error).toEqualTypeOf<ApiError | null>();
      const title = useApiQuery(thingsApi.get, { params: { id: '1' } }, { select: (thing) => thing.title });
      expectTypeOf(title.data).toEqualTypeOf<string | undefined>();
      expectTypeOf(useApiInfiniteQuery(thingsApi.list, {}).data).toEqualTypeOf<Thing[] | undefined>();
      // @ts-expect-error params are required
      useApiQuery(thingsApi.get, {});
      // @ts-expect-error not a list
      useApiInfiniteQuery(meApi.get, {});
    };
    expectTypeOf(useQueries).toBeFunction();
  });

  it('mutations', () => {
    const useMutations = () => {
      const update = useApiMutation(thingsApi.update, {
        onSuccess: (thing) => expectTypeOf(thing).toEqualTypeOf<Thing>(),
      });
      expectTypeOf(update.mutate).parameter(0).toEqualTypeOf<{
        params: { id: string };
        body: { title: string; tag?: string | undefined };
      }>();
      expectTypeOf(update.data).toEqualTypeOf<Thing | undefined>();
      expectTypeOf(useApiMutation(meApi.update).mutateAsync({ body: { locale: 'ru' } })).resolves.toEqualTypeOf<Me>();
      // Nothing to send: no argument needed.
      useApiMutation(meApi.revokeOtherSessions).mutate();
      // @ts-expect-error the body is required
      update.mutate({ params: { id: '1' } });
    };
    expectTypeOf(useMutations).toBeFunction();
  });
});
