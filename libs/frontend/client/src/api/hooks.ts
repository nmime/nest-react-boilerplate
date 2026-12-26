import type { Endpoint, OutputOf, Page, RequestOf } from '@app/contracts';
import {
  type InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  type UseMutationOptions,
  useQuery,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { VariablesOf } from './api-client';
import type { ApiError } from './api-error';
import { endpointKey, requestKey, useAppQueryClient } from './query-client';

type ApiQueryOptions<E extends Endpoint, Data> = Omit<
  UseQueryOptions<OutputOf<E>, ApiError, Data>,
  'queryKey' | 'queryFn'
>;

export function useApiQuery<E extends Endpoint, Data = OutputOf<E>>(
  endpoint: E,
  request: RequestOf<E>,
  options?: ApiQueryOptions<E, Data>,
): UseQueryResult<Data, ApiError> {
  const { api } = useAppQueryClient();
  return useQuery({
    ...options,
    queryKey: requestKey(endpoint, request),
    queryFn: ({ signal }) => api.call(endpoint, request, { signal }),
  });
}

type ItemOf<E extends Endpoint> = OutputOf<E> extends Page<infer Item> ? Item : never;

const allItems = <Item>({ pages }: InfiniteData<Page<Item>>) => pages.flatMap(({ items }) => items);

/**
 * A list with cursor pages. `data` holds the items of all pages loaded so far; `fetchNextPage` adds one. When the filters
 * change, the previous items stay as `isPlaceholderData` until the new ones arrive.
 */
export function useApiInfiniteQuery<E extends Endpoint>(
  // Only endpoints that answer with a page.
  endpoint: E & ([ItemOf<E>] extends [never] ? never : unknown),
  request: RequestOf<E>,
) {
  const { api } = useAppQueryClient();
  const { query, ...rest }: { query?: Record<string, unknown> } = request;
  return useInfiniteQuery({
    // Same endpoint and request as a plain query, but the cached value has another shape.
    queryKey: [...requestKey(endpoint, request), 'pages'],
    queryFn: async ({ signal, pageParam }) => {
      const paged = { ...rest, query: { ...query, cursor: pageParam } };
      const page: unknown = await api.call<Endpoint>(endpoint, paged, { signal });
      return page as Page<ItemOf<E>>;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ nextCursor }) => nextCursor,
    select: allItems<ItemOf<E>>,
    placeholderData: keepPreviousData,
  });
}

type ApiMutationOptions<E extends Endpoint> = Omit<
  UseMutationOptions<OutputOf<E>, ApiError, VariablesOf<E>>,
  'mutationFn' | 'meta'
> & {
  /** Endpoints whose cached requests are out of date afterwards; the mutation stays pending until they are reloaded. */
  invalidates?: readonly Endpoint[];
  /** The caller shows the error itself, for example inside the form. */
  silentError?: boolean;
};

export function useApiMutation<E extends Endpoint>(
  endpoint: E,
  { invalidates = [], silentError = false, onSuccess, ...options }: ApiMutationOptions<E> = {},
) {
  const client = useAppQueryClient();
  return useMutation<OutputOf<E>, ApiError, VariablesOf<E>>({
    ...options,
    meta: { silentError },
    mutationFn: (variables) => client.api.call(endpoint, variables),
    onSuccess: async (...result) => {
      await Promise.all(invalidates.map((target) => client.invalidateQueries({ queryKey: endpointKey(target) })));
      await onSuccess?.(...result);
    },
  });
}
