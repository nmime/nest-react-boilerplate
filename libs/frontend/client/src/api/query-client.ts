import { type Endpoint, type Me, meApi, type RequestOf } from '@app/contracts';
import { MutationCache, QueryClient, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../error-message';
import type { I18n } from '../i18n/i18n';
import { type ApiClient, type ApiClientOptions, createApiClient } from './api-client';
import { ApiError, isUnauthorized } from './api-error';

/** Matches every cached request of an endpoint. */
export const endpointKey = ({ path, method }: Endpoint) => [path, method] as const;
export const requestKey = (endpoint: Endpoint, request: object) => [...endpointKey(endpoint), request] as const;
export const sessionKey = requestKey(meApi.get, {});

const longestRetryAfterMs = 10_000;
const retriedStatuses = [408, 429, 502, 503, 504];

function shouldRetry(failureCount: number, error: Error): boolean {
  if (failureCount > 0 || !(error instanceof ApiError)) return false;
  const temporary = ['network', 'timeout'].includes(error.code) || retriedStatuses.includes(error.status);
  return temporary && (error.retryAfterMs ?? 0) <= longestRetryAfterMs;
}

const retryDelay = (_: number, error: Error) => (error instanceof ApiError ? error.retryAfterMs : null) ?? 1000;

interface AppQueryClientOptions extends Pick<ApiClientOptions, 'baseUrl' | 'timeoutMs'> {
  i18n: I18n;
  /** Shows a failed mutation, for example as a toast. Not called with `silentError` or for an ended session. */
  onError: (message: string, error: Error) => void;
}

/** A query client that knows the API and keeps the cache of one account at a time. */
export class AppQueryClient extends QueryClient {
  readonly api: ApiClient;
  #account: string | null | undefined;

  constructor({ i18n, onError, baseUrl, timeoutMs }: AppQueryClientOptions) {
    super({
      mutationCache: new MutationCache({
        onError: (error, _variables, _result, mutation) => {
          if (mutation.meta?.['silentError'] || isUnauthorized(error)) return;
          onError(errorMessage(i18n.translator, error), error);
        },
      }),
      defaultOptions: {
        queries: {
          staleTime: 30_000,
          retry: shouldRetry,
          retryDelay,
          // Webviews misreport being offline; a paused request would show a spinner forever.
          networkMode: 'always',
          refetchOnReconnect: true,
          refetchOnWindowFocus: false,
        },
        mutations: { retry: false, networkMode: 'always' },
      },
    });
    this.api = createApiClient({
      baseUrl,
      timeoutMs,
      locale: () => i18n.locale,
      onUnauthorized: (endpoint) => this.#confirmSession(endpoint),
    });
    this.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'success' && event.query.queryKey[0] === sessionKey[0]) {
        this.#separateAccounts(this.getQueryData<Me | null>(sessionKey)?.id ?? null);
      }
    });
  }

  /** Drops the cached answer to one request, for something that no longer exists. */
  forget<E extends Endpoint>(endpoint: E, request: RequestOf<E>) {
    this.removeQueries({ queryKey: requestKey(endpoint, request), exact: true });
  }

  /** Asks again who is signed in, instead of trusting an answer that may be older than the last sign-in. */
  #confirmSession(endpoint: Endpoint) {
    if (endpoint === meApi.get || !this.getQueryData(sessionKey)) return;
    void this.invalidateQueries({ queryKey: sessionKey, refetchType: 'all' }, { cancelRefetch: false });
  }

  #separateAccounts(account: string | null) {
    const previous = this.#account;
    this.#account = account;
    if (previous === undefined || previous === account) return;
    this.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== sessionKey[0] });
  }
}

export const createAppQueryClient = (options: AppQueryClientOptions) => new AppQueryClient(options);

export function useAppQueryClient(): AppQueryClient {
  const client = useQueryClient();
  if (!(client instanceof AppQueryClient))
    throw new Error('QueryClientProvider needs a client of createAppQueryClient');
  return client;
}
